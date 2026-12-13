import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { randomBytes } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const app = express();
const server = http.createServer(app);
const allowedOrigin = process.env.CLIENT_ORIGIN || true;

app.use(cors({ origin: allowedOrigin }));
app.get('/health', (_req, res) => res.json({ ok: true, app: 'NOBARIN' }));

const io = new Server(server, {
  cors: { origin: allowedOrigin, methods: ['GET', 'POST'] }
  });

  const rooms = new Map();
  const makeCode = () => randomBytes(3).toString('hex').toUpperCase();

  function publicRoom(room) {
    return {
        code: room.code,
            videoId: room.videoId,
                playback: room.playback,
                    members: [...room.members.values()].map(({ id, name }) => ({ id, name }))
                      };
                      }

                      io.on('connection', (socket) => {
                        socket.on('room:create', ({ name }, callback = () => {}) => {
                            let code = makeCode();
                                while (rooms.has(code)) code = makeCode();
                                    const room = {
                                          code,
                                                hostId: socket.id,
                                                      videoId: '',
                                                            playback: { playing: false, time: 0, updatedAt: Date.now() },
                                                                  members: new Map([[socket.id, { id: socket.id, name: String(name || 'Tamu').slice(0, 24) }]])
                                                                      };
                                                                          rooms.set(code, room);
                                                                              socket.join(code);
                                                                                  callback({ ok: true, room: publicRoom(room), selfId: socket.id });
                                                                                    });

                                                                                      socket.on('room:join', ({ code, name }, callback = () => {}) => {
                                                                                          const normalized = String(code || '').trim().toUpperCase();
                                                                                              const room = rooms.get(normalized);
                                                                                                  if (!room) return callback({ ok: false, error: 'Room tidak ditemukan. Periksa kode undangan.' });
                                                                                                      if (room.members.size >= 2) return callback({ ok: false, error: 'Room ini sudah penuh (maksimal 2 orang).' });
                                                                                                          if (room.members.has(socket.id)) return callback({ ok: true, room: publicRoom(room), selfId: socket.id });
                                                                                                              room.members.set(socket.id, { id: socket.id, name: String(name || 'Tamu').slice(0, 24) });
                                                                                                                  socket.join(normalized);
                                                                                                                      socket.to(normalized).emit('peer:joined', { peerId: socket.id, name: String(name || 'Tamu').slice(0, 24) });
                                                                                                                          callback({ ok: true, room: publicRoom(room), selfId: socket.id });
                                                                                                                              io.to(normalized).emit('room:updated', publicRoom(room));
                                                                                                                                });

                                                                                                                                  socket.on('webrtc:signal', ({ to, signal }) => {
                                                                                                                                      if (to && signal) io.to(to).emit('webrtc:signal', { from: socket.id, signal });
                                                                                                                                        });

                                                                                                                                          socket.on('video:change', ({ code, videoId }) => {
                                                                                                                                              const room = rooms.get(String(code || '').toUpperCase());
                                                                                                                                                  if (!room || !room.members.has(socket.id)) return;
                                                                                                                                                      room.videoId = String(videoId || '');
                                                                                                                                                          room.playback = { playing: false, time: 0, updatedAt: Date.now() };
                                                                                                                                                              socket.to(room.code).emit('video:change', { videoId: room.videoId });
                                                                                                                                                                  io.to(room.code).emit('room:updated', publicRoom(room));
                                                                                                                                                                    });

                                                                                                                                                                      socket.on('chat:message', ({ code, text }) => {
                                                                                                                                                                          const room = rooms.get(String(code || '').toUpperCase());
                                                                                                                                                                              const message = String(text || '').trim().slice(0, 500);
                                                                                                                                                                                  if (!room || !room.members.has(socket.id) || !message) return;
                                                                                                                                                                                      const sender = room.members.get(socket.id);
                                                                                                                                                                                          io.to(room.code).emit('chat:message', { id: Date.now() + Math.random(), name: sender.name, text: message });
                                                                                                                                                                                            });

                                                                                                                                                                                              socket.on('playback:update', ({ code, playing, time }) => {
                                                                                                                                                                                                  const room = rooms.get(String(code || '').toUpperCase());
                                                                                                                                                                                                      if (!room || !room.members.has(socket.id)) return;
                                                                                                                                                                                                          room.playback = {
                                                                                                                                                                                                                playing: Boolean(playing),
                                                                                                                                                                                                                      time: Math.max(0, Number(time) || 0),
                                                                                                                                                                                                                            updatedAt: Date.now()
                                                                                                                                                                                                                                };
                                                                                                                                                                                                                                    socket.to(room.code).emit('playback:update', room.playback);
                                                                                                                                                                                                                                      });

                                                                                                                                                                                                                                        socket.on('room:leave', ({ code }) => leaveRoom(socket, code));
                                                                                                                                                                                                                                          socket.on('disconnect', () => {
                                                                                                                                                                                                                                              for (const [code, room] of rooms) {
                                                                                                                                                                                                                                                    if (room.members.has(socket.id)) leaveRoom(socket, code);
                                                                                                                                                                                                                                                        }
                                                                                                                                                                                                                                                          });
                                                                                                                                                                                                                                                          });

                                                                                                                                                                                                                                                          function leaveRoom(socket, code) {
                                                                                                                                                                                                                                                            const normalized = String(code || '').toUpperCase();
                                                                                                                                                                                                                                                              const room = rooms.get(normalized);
                                                                                                                                                                                                                                                                if (!room || !room.members.has(socket.id)) return;
                                                                                                                                                                                                                                                                  room.members.delete(socket.id);
                                                                                                                                                                                                                                                                    socket.leave(normalized);
                                                                                                                                                                                                                                                                      socket.to(normalized).emit('peer:left', { peerId: socket.id });
                                                                                                                                                                                                                                                                        if (room.members.size === 0) rooms.delete(normalized);
                                                                                                                                                                                                                                                                          else io.to(normalized).emit('room:updated', publicRoom(room));
                                                                                                                                                                                                                                                                          }

                                                                                                                                                                                                                                                                          const __dirname = path.dirname(fileURLToPath(import.meta.url));
                                                                                                                                                                                                                                                                          const distPath = path.resolve(__dirname, '../dist');
                                                                                                                                                                                                                                                                          if (process.env.NODE_ENV === 'production') {
                                                                                                                                                                                                                                                                            app.use(express.static(distPath));
                                                                                                                                                                                                                                                                              app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
                                                                                                                                                                                                                                                                              }

                                                                                                                                                                                                                                                                              const port = Number(process.env.PORT || 3001);
                                                                                                                                                                                                                                                                              server.listen(port, '0.0.0.0', () => console.log(`NOBARIN server running on :${port}`));
                                                                                                                                                                                                                                                                              