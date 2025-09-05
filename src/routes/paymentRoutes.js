// src/routes/paymentRoutes.js
const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const authMiddleware = require('../middleware/authMiddleware'); // 引入认证中间件

// 所有支付相关路由都需要认证
router.use(authMiddleware);

router.get('/deposit-address', paymentController.getDepositAddress);
router.post('/confirm-deposit', paymentController.confirmDeposit); // 用户告知已充值
router.post('/create-order', paymentController.createPaymentOrder);
router.get('/history', paymentController.getTransactionHistory);

// 管理员接口 (MVP中简化，真实系统需要严格的管理员权限控制)
router.post('/admin/confirm-deposit', paymentController.adminConfirmDeposit);


module.exports = router;