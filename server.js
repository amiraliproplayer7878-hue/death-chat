const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Server } = require('socket.io');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const store = require('./store');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET || 'change-this-local-chat-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 86400000 }
});

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(sessionMiddleware);
app.put('/upload-gif', express.raw({ type: 'image/gif', limit: '8mb' }), (req, res) => {
    if (!req.session.user) return res.sendStatus(401);
    const file = req.body;
    if (!Buffer.isBuffer(file) || file.length < 10 || (!file.subarray(0, 6).equals(Buffer.from('GIF87a')) && !file.subarray(0, 6).equals(Buffer.from('GIF89a')))) {
        return res.status(415).json({ error: 'فایل انتخاب‌شده GIF معتبر نیست.' });
    }
    const uploadDirectory = path.join(__dirname, 'public', 'uploads');
    fs.mkdirSync(uploadDirectory, { recursive: true });
    const existingFiles = fs.readdirSync(uploadDirectory).filter((name) => name.endsWith('.gif'));
    const usedSpace = existingFiles.reduce((total, name) => total + fs.statSync(path.join(uploadDirectory, name)).size, 0);
    if (usedSpace + file.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'فضای گالری GIF پر شده است.' });
    const filename = crypto.randomUUID() + '.gif';
    fs.writeFileSync(path.join(uploadDirectory, filename), file, { flag: 'wx' });
    res.json({ url: `/uploads/${filename}` });
});
app.use(express.static(path.join(__dirname, 'public')));
io.engine.use(sessionMiddleware);

app.get('/health', (req, res) => res.json({ ok: true, service: 'death-chat' }));
app.get('/', (req, res) => res.redirect(req.session.user ? '/home' : '/login'));
app.get('/login', (req, res) => req.session.user ? res.redirect('/home') : res.render('login', { error: null }));
app.post('/login', async (req, res) => {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const user = store.findUser(username);
    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(401).render('login', { error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }
    req.session.regenerate((error) => {
        if (error) return res.status(500).send('خطا در ساخت نشست کاربری.');
        req.session.user = { id: user.id, username: user.username, role: user.role };
        req.session.hasSeenHome = false;
        req.session.save(() => res.redirect('/home'));
    });
});
app.get('/home', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    req.session.hasSeenHome = true;
    res.render('home', { user: req.session.user });
});
app.get('/chat', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    if (!req.session.hasSeenHome) return res.redirect('/home');
    const uploadDirectory = path.join(__dirname, 'public', 'uploads');
    const gifs = fs.existsSync(uploadDirectory) ? fs.readdirSync(uploadDirectory).filter((name) => name.endsWith('.gif')).map((name) => '/uploads/' + name) : [];
    res.render('chat', { user: req.session.user, messages: store.getMessages(), gifs });
});
app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));
app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

io.use((socket, next) => {
    const user = socket.request.session?.user;
    if (!user) return next(new Error('برای ورود به چت ابتدا وارد حساب شوید.'));
    socket.user = user;
    next();
});
io.on('connection', (socket) => {
    socket.on('chat message', (data = {}) => {
        const text = String(data.message || '').trim();
        if (!text || text.length > 2000) return;
        const replyTo = data.replyTo && typeof data.replyTo.message === 'string'
            ? { sender: String(data.replyTo.sender || '').slice(0, 40), message: data.replyTo.message.slice(0, 300) }
            : null;
        io.emit('chat message', store.addMessage({ sender: socket.user.username, message: text, replyTo }));
    });
    socket.on('edit message', (data = {}) => {
        const text = String(data.newMessage || '').trim();
        if (!text || text.length > 2000) return;
        const updated = store.editMessage(String(data.id || ''), socket.user.username, text);
        if (updated) io.emit('message edited', updated);
    });
    socket.on('pin message', (data = {}) => {
        if (!['owner', 'admin'].includes(socket.user.role)) return;
        const updated = store.pinMessage(String(data.id || ''), Boolean(data.pinned));
        if (updated) io.emit('message pinned', updated);
    });    socket.on('delete message', (id) => {
        if (store.deleteMessage(String(id || ''), socket.user.username)) io.emit('message deleted', String(id));
    });
});

async function ensureAdminAccount() {
    const username = String(process.env.CHAT_ADMIN_USERNAME || '').trim();
    const password = String(process.env.CHAT_ADMIN_PASSWORD || '');
    if (!username || password.length < 8) return;
    const existing = store.findUser(username);
    if (existing) {
        if (existing.role !== 'owner') store.updateUserRole(username, 'owner');
        return;
    }
    store.addUser({ username, password: await bcrypt.hash(password, 12), role: 'owner' });
    console.log(`Created owner account: ${username}`);
}
const port = Number(process.env.PORT) || 3000;
ensureAdminAccount().then(() => server.listen(port, '0.0.0.0', () => console.log('Death Chat ready on port ' + port))).catch((error) => { console.error('Startup failed:', error); process.exit(1); });
