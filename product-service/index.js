import express from 'express';
import db from './db.js';

const app = express();
app.use(express.json());

const router = express.Router();

// List products
router.get('/', async (_req, res) => {
  try {
    const result = await db.query('SELECT * FROM books ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error('List products error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get product by id
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid product id' });
    }

    const result = await db.query('SELECT * FROM books WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Get product error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create product
router.post('/', async (req, res) => {
  try {
    const { title, author, price, stock = 100 } = req.body;
    if (!title || !author) {
      return res.status(400).json({ error: 'title and author required' });
    }

    const normalizedPrice = Number(price ?? 0);
    const normalizedStock = Number(stock ?? 100);
    if (!Number.isFinite(normalizedPrice) || normalizedPrice < 0) {
      return res.status(400).json({ error: 'price must be a non-negative number' });
    }
    if (!Number.isInteger(normalizedStock) || normalizedStock < 0) {
      return res.status(400).json({ error: 'stock must be a non-negative integer' });
    }

    const result = await db.query(
      'INSERT INTO books (title, author, price, stock) VALUES ($1,$2,$3,$4) RETURNING *',
      [title, author, normalizedPrice, normalizedStock]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Create product error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update product
router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, author, price, stock } = req.body;
    const result = await db.query(
      'UPDATE books SET title = COALESCE($1,title), author = COALESCE($2,author), price = COALESCE($3,price), stock = COALESCE($4,stock) WHERE id=$5 RETURNING *',
      [title ?? null, author ?? null, price ?? null, stock ?? null, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Update product error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete product
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await db.query('DELETE FROM books WHERE id=$1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json({ message: 'Deleted', id });
  } catch (err) {
    console.error('Delete product error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Support both direct REST paths (/products/...) and gateway-stripped paths (/...).
app.use('/products', router);
app.use('/', router);

const PORT = 8002;

db.ready
  .then(() => app.listen(PORT, () => console.log(`Product Service running on ${PORT}`)))
  .catch(err => {
    console.error('Product database startup failed:', err);
    process.exit(1);
  });
