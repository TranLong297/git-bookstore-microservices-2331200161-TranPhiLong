import express from 'express';
import morgan from 'morgan';
import { createProxyMiddleware } from 'http-proxy-middleware';

const app = express();
app.use(morgan(process.env.LOG_LEVEL === 'debug' ? 'dev' : 'tiny'));

function proxy(target) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    proxyTimeout: 10000,
    timeout: 10000,
    on: {
      error(err, _req, res) {
        console.error(`Proxy error to ${target}:`, err.message);
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
        }
        res.end(JSON.stringify({ error: 'Downstream service unavailable' }));
      }
    }
  });
}

// API routes. Express removes the mounted prefix before proxying, so:
// /api/users/login    -> user-service /login
// /api/products       -> product-service /
// /api/orders         -> order-service /
app.use('/api/users', proxy('http://user-service:8001'));
app.use('/api/products', proxy('http://product-service:8002'));
app.use('/api/orders', proxy('http://order-service:8003'));

// Everything else goes to the frontend.
app.use('/', proxy('http://frontend:3000'));

const PORT = 8000;
app.listen(PORT, () => console.log(`API Gateway running on ${PORT}`));
