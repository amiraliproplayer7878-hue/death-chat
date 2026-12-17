const bcrypt = require('bcryptjs');
const store = require('./store');

async function seed() {
    const username = String(process.env.CHAT_ADMIN_USERNAME || '').trim();
    const password = String(process.env.CHAT_ADMIN_PASSWORD || '');
    if (!username || password.length < 8) {
        console.error('Set CHAT_ADMIN_USERNAME and CHAT_ADMIN_PASSWORD (at least 8 characters) before seeding.');
        process.exitCode = 1;
        return;
    }
    const added = store.addUser({ username, password: await bcrypt.hash(password, 12), role: 'owner' });
    console.log(added ? `Created local account: ${username}` : `Account already exists: ${username}`);
}

seed().catch((error) => {
    console.error('Could not create account:', error);
    process.exitCode = 1;
});
