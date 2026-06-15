/**
 * Backend configuration.
 * Set SERVER_HOST to your PC's LAN IP (ipconfig) so staff/admin phones can connect.
 * Example: SERVER_HOST=192.168.1.5
 */
module.exports = {
  PORT: process.env.PORT || 5000,
  SERVER_HOST: process.env.SERVER_HOST || '0.0.0.0',
  MONGODB_URI: process.env.MONGODB_URI || '',
  FACE_MATCH_THRESHOLD: Number(process.env.FACE_MATCH_THRESHOLD || 0.45), // 0.45 is strict, prevents proxies
};
