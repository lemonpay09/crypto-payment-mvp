// src/controllers/authController.js
const db = require('../database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

exports.register = (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }

    // MVP简化：为每个用户生成或分配一个TRON测试网地址用于收款
    // 实际应用中需要安全的HD钱包管理方案来生成唯一地址
    // 这里我们暂时留空，或让用户自行填写一个已有的测试网地址
    // 或者，更简单的MVP，所有用户充值到平台的一个固定测试网地址，通过其他方式区分（如让用户提交TXID）
    const userTronAddress = null; // 或 "YOUR_PLATFORM_TESTNET_DEPOSIT_ADDRESS";

    bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) return res.status(500).json({ message: "Error hashing password" });

        const sql = 'INSERT INTO users (email, password, tron_address) VALUES (?, ?, ?)';
        db.run(sql, [email, hashedPassword, userTronAddress], function (err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(409).json({ message: "Email already exists" });
                }
                return res.status(500).json({ message: "Error registering user", error: err.message });
            }
            res.status(201).json({ message: "User registered successfully", userId: this.lastID });
        });
    });
};

exports.login = (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }

    const sql = 'SELECT * FROM users WHERE email = ?';
    db.get(sql, [email], (err, user) => {
        if (err) return res.status(500).json({ message: "Error logging in", error: err.message });
        if (!user) return res.status(404).json({ message: "User not found" });

        bcrypt.compare(password, user.password, (err, isMatch) => {
            if (err) return res.status(500).json({ message: "Error comparing passwords" });
            if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

            const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '1h' });
            res.json({ message: "Logged in successfully", token, userId: user.id, email: user.email });
        });
    });
};