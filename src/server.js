// src/server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./database'); // 初始化数据库连接和表
const authRoutes = require('./routes/authRoutes');
const paymentRoutes = require('./routes/paymentRoutes'); 

const app = express();
const port = process.env.PORT || 3000;

app.use(cors()); // 允许跨域请求
app.use(express.json()); // 解析JSON请求体
app.use(express.urlencoded({ extended: true })); // 解析URL编码的请求体

// 静态文件服务 (如果前端文件放在public目录)
app.use(express.static('public'));

// 路由
app.use('/api/auth', authRoutes);
app.use('/api/payment', paymentRoutes); 

app.get('/', (req, res) => {
    res.send('Crypto Payment MVP Backend is running!');
});

app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
});