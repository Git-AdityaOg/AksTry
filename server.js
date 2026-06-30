const express = require('express');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.json({
    message: 'Hello from MyApp DevOps Project!',
    hostname: os.hostname(),
    timestamp: new Date().toISOString(),
    environment: process.env.APP_ENV || 'local'
  });
});

// Health check endpoint - useful for AKS liveness/readiness probes
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy' });
});

app.listen(PORT, () => {
  console.log(`App running on port ${PORT}`);
});
