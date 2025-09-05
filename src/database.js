// src/database.js
const sqlite3 = require('sqlite3').verbose();
require('dotenv').config(); // 加载 .env 文件

const dbPath = process.env.DATABASE_PATH || './database.db';
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initializeDB();
    }
});

function initializeDB() {
    db.serialize(() => {
        // 用户表
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            tron_address TEXT, -- 用于接收用户充值的TRON地址 (MVP简化：可以先公用一个)
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`, (err) => {
            if (err) console.error("Error creating users table", err);
            else console.log("Users table checked/created.");
        });

        // 订单/交易表 (简化)
        db.run(`CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            type TEXT, -- 'DEPOSIT', 'WITHDRAWAL'
            asset TEXT DEFAULT 'USDT_TRC20',
            amount REAL,
            from_address TEXT,
            to_address TEXT,
            tron_tx_id TEXT, -- TRON网络交易ID
            status TEXT, -- 'PENDING', 'CONFIRMED', 'FAILED'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )`, (err) => {
            if (err) console.error("Error creating transactions table", err);
            else console.log("Transactions table checked/created.");
        });
        // 更多表结构后续添加...
    });
}

module.exports = db;