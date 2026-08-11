import express from 'express';
import axios from 'axios';
import db from './db.js';
import { connectToBroker, publishMessage } from './broker.js';

const app = express();
app.use(express.json());

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://product-service:8002';

// RabbitMQ
connectToBroker().catch(err => console.error('Broker init error:', err.message));

const router = express.Router();

// Create order
router.post('/', async (req, res) => {
  try {
    const productId = Number(req.body.productId);
    const quantity = Number(req.body.quantity);

    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'A valid productId is required' });
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }

    let product;
    try {
      const productResponse = await axios.get(
        `${PRODUCT_SERVICE_URL}/products/${productId}`,
        { timeout: 5000 }
      );
      product = productResponse.data;
    } catch (err) {
      if (err.response?.status === 404) {
        return res.status(404).json({ error: 'Product not found' });
      }
      console.error('Product service request failed:', err.message);
      return res.status(503).json({ error: 'Product service unavailable' });
    }

    if (Number(product.stock) < quantity) {
      return res.status(400).json({ error: 'Insufficient product stock' });
    }

    const result = await db.query(
      'INSERT INTO orders (product_id, quantity, status) VALUES ($1, $2, $3) RETURNING *',
      [productId, quantity, 'PENDING']
    );
    const order = result.rows[0];

    const event = {
      event: 'ORDER_CREATED',
      orderId: order.id,
      product: {
        id: product.id,
        title: product.title,
        author: product.author,
        price: product.price
      },
      quantity: order.quantity,
      status: order.status,
      createdAt: order.created_at
    };

    await publishMessage('order.created', event);
    console.log(
      `[Order Service] Published event to RabbitMQ queue "order.created": ${JSON.stringify(event)}`
    );

    res.status(201).json({
      message: 'Order created',
      order,
      product
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// List orders
router.get('/', async (_req, res) => {
  try {
    const result = await db.query('SELECT * FROM orders ORDER BY id DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('List orders error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get order by id
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid order id' });
    }

    const result = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Get order error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Support both /orders/... (direct service testing) and /... (API Gateway strips /api/orders).
app.use('/orders', router);
app.use('/', router);

const PORT = 8003;

db.ready
  .then(() => app.listen(PORT, () => console.log(`Order Service running on ${PORT}`)))
  .catch(err => {
    console.error('Order database startup failed:', err);
    process.exit(1);
  });
