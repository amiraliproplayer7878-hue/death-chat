const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dataDirectory = path.join(__dirname, 'data');
const dataFile = path.join(dataDirectory, 'chat.json');

function readData() {
    try { return JSON.parse(fs.readFileSync(dataFile, 'utf8')); }
    catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return { users: [], messages: [] };
    }
}
function writeData(data) {
    fs.mkdirSync(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(temporaryFile, dataFile);
}
function findUser(username) {
    return readData().users.find((user) => user.username.toLowerCase() === username.toLowerCase());
}
function updateUserRole(username, role) {
    const data = readData();
    const user = data.users.find((item) => item.username.toLowerCase() === username.toLowerCase());
    if (!user) return false;
    user.role = role;
    writeData(data);
    return true;
}function addUser(user) {
    const data = readData();
    if (data.users.some((item) => item.username.toLowerCase() === user.username.toLowerCase())) return false;
    data.users.push({ id: crypto.randomUUID(), ...user });
    writeData(data);
    return true;
}
function getMessages() { return readData().messages.slice(-200); }
function addMessage(message) {
    const data = readData();
    const saved = { _id: crypto.randomUUID(), ...message, isEdited: false, createdAt: new Date().toISOString() };
    data.messages.push(saved);
    data.messages = data.messages.slice(-1000);
    writeData(data);
    return saved;
}
function editMessage(id, username, text) {
    const data = readData();
    const message = data.messages.find((item) => item._id === id && item.sender === username);
    if (!message) return null;
    message.message = text;
    message.isEdited = true;
    writeData(data);
    return message;
}
function pinMessage(id, pinned) {
    const data = readData();
    const message = data.messages.find((item) => item._id === id);
    if (!message) return null;
    data.messages.forEach((item) => { item.pinned = false; });
    message.pinned = pinned;
    writeData(data);
    return message;
}
function deleteMessage(id, username) {
    const data = readData();
    const index = data.messages.findIndex((item) => item._id === id && item.sender === username);
    if (index < 0) return false;
    data.messages.splice(index, 1);
    writeData(data);
    return true;
}
module.exports = { findUser, addUser, updateUserRole, getMessages, addMessage, editMessage, pinMessage, deleteMessage };
