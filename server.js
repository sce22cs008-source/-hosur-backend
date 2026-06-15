require('dotenv').config();
const os = require('os');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const attendanceRoutes = require('./routes/attendanceRoutes');
const staffRoutes = require('./routes/staffRoutes');
const { loadModels } = require('./utils/faceRecognition');
const config = require('./config');
const ngrok = require('ngrok');
const fs = require('fs');
const path = require('path');

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.set('io', io);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'hosur-infratech-attendance', time: new Date().toISOString() });
});

app.use('/api/attendance', attendanceRoutes);
app.use('/api/staff', staffRoutes);

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

process.on('uncaughtException', (err) => {
  console.error('\n[ERROR] Uncaught exception:', err.message || err);
});

process.on('unhandledRejection', (err) => {
  console.error('\n[ERROR] Unhandled rejection:', err?.message || err);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down backend...');
  process.exit(0);
});

const startServer = async () => {
  try {
    await loadModels();

    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`\nPort ${config.PORT} is already in use.`);
        console.error('Run START-BACKEND.bat — it stops the old process automatically.');
        console.error(`Or: netstat -ano | findstr :${config.PORT}`);
        console.error('     taskkill /F /PID <pid>\n');
        process.exit(1);
      }
      console.error('Server error:', error);
      process.exit(1);
    });

    server.listen(config.PORT, config.SERVER_HOST, async () => {
      const lanIp = getLanIp();
      console.log('');
      console.log('========================================');
      console.log('  HOSUR INFRATECH BACKEND — RUNNING');
      console.log('========================================');
      console.log(`  Local:   http://127.0.0.1:${config.PORT}`);
      console.log(`  Phone:   http://${lanIp}:${config.PORT}`);
      console.log(`  Health:  http://${lanIp}:${config.PORT}/api/health`);
      console.log('----------------------------------------');
      
      try {
        console.log('  Starting ngrok tunnel for mobile access...');
        const url = await ngrok.connect(config.PORT);
        console.log(`  Ngrok:   ${url}`);
        
        // Save to staff app
        const envPath = path.join(__dirname, '..', '..', 'hosur-infratech-staff-app', 'src', 'config', 'env.json');
        fs.writeFileSync(envPath, JSON.stringify({ NGROK_URL: url }, null, 2));
        console.log('  Saved Ngrok URL to staff app env.json');
      } catch (err) {
        console.error('  Ngrok failed to start:', err.message);
      }

      console.log('----------------------------------------');
      console.log('  KEEP THIS WINDOW OPEN while using app');
      console.log('  Press Ctrl+C to stop the server');
      console.log('========================================');
      console.log('');
    });
  } catch (error) {
    console.error('Error starting server:', error);
    process.exit(1);
  }
};

startServer();
