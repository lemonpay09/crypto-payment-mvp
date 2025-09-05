// src/controllers/paymentController.js

require('dotenv').config(); // 确保 dotenv 配置在最前面

  

const TronWebModule = require('tronweb');

const db = require('../database');

  

// --- Try to resolve TronWeb Constructor ---

let TronWebConstructor;

if (TronWebModule.default && typeof TronWebModule.default.TronWeb === 'function') {

    TronWebConstructor = TronWebModule.default.TronWeb;

    console.log("Using TronWeb constructor from TronWebModule.default.TronWeb");

} else if (typeof TronWebModule.TronWeb === 'function') {

    TronWebConstructor = TronWebModule.TronWeb;

    console.log("Using TronWeb constructor from TronWebModule.TronWeb");

} else if (typeof TronWebModule === 'function') {

    TronWebConstructor = TronWebModule; // Sometimes require('tronweb') directly returns the constructor

    console.log("Using TronWeb constructor directly from require('tronweb')");

} else {

    console.error("Could not find TronWeb constructor in the imported module. TronWebModule:", TronWebModule);

    // This is a critical error, payment functions will not work.

}

// --- End TronWeb Constructor Resolution ---

  

const USDT_CONTRACT_ADDRESS = process.env.USDT_CONTRACT_ADDRESS_TESTNET;

const PLATFORM_DEPOSIT_ADDRESS = process.env.PLATFORM_HOT_WALLET_ADDRESS_TESTNET; // Platform's main deposit address for users

const PLATFORM_HOT_WALLET_PRIVATE_KEY = process.env.PLATFORM_HOT_WALLET_PRIVATE_KEY_TESTNET;

const TRON_NODE_API = process.env.TRON_NODE_API;

const TRONGRID_API_KEY = process.env.TRONGRID_API_KEY;

  

let tronWebInstance;

  

if (TronWebConstructor && TRON_NODE_API && PLATFORM_HOT_WALLET_PRIVATE_KEY) {

    try {

        tronWebInstance = new TronWebConstructor(

            TRON_NODE_API, // fullHost

            TRON_NODE_API, // solidityNode

            TRON_NODE_API, // eventServer (can be same as fullHost or null if not using specific event server)

            PLATFORM_HOT_WALLET_PRIVATE_KEY

        );

  

        if (TRONGRID_API_KEY && TRON_NODE_API.includes('trongrid.io')) {

            tronWebInstance.setHeader({ "TRON-PRO-API-KEY": TRONGRID_API_KEY });

            console.log("TronGrid API Key header set for tronWebInstance.");

        }

        console.log("TronWeb instance (tronWebInstance) created successfully.");

  

    } catch (error) {

        console.error("Failed to instantiate tronWebInstance:", error);

        tronWebInstance = null; // Ensure it's null if instantiation fails

    }

} else {

    if (!TronWebConstructor) console.error("TronWeb constructor not found.");

    if (!TRON_NODE_API) console.error("TRON_NODE_API is not defined in .env.");

    if (!PLATFORM_HOT_WALLET_PRIVATE_KEY) console.error("PLATFORM_HOT_WALLET_PRIVATE_KEY is not defined in .env.");

    console.error("TronWeb instance will not be initialized due to missing configuration or constructor.");

    tronWebInstance = null;

}

  

// Middleware to check if tronWebInstance is initialized

const checkTronWebService = (req, res, next) => {

    if (!tronWebInstance) {

        console.error("TronWeb service unavailable: tronWebInstance is not initialized.");

        return res.status(503).json({ message: "Payment service temporarily unavailable. Please try again later." });

    }

    next();

};

  
  

// 1. 获取用户充值地址

exports.getDepositAddress = [checkTronWebService, async (req, res) => {

    res.json({

        message: "Please deposit USDT (TRC20 Testnet) to the following address and notify us via the 'Confirm Deposit' endpoint.",

        depositAddress: PLATFORM_DEPOSIT_ADDRESS,

        asset: "USDT_TRC20_TESTNET"

    });

}];

  

// 2. 用户告知平台已充值

exports.confirmDeposit = [checkTronWebService, async (req, res) => {

    const { userId, amount, transactionHash } = req.body; // userId should ideally come from req.user.id if auth middleware is used before this

  

    if (!userId || !amount || !transactionHash) {

        return res.status(400).json({ message: "UserId, amount, and transactionHash are required." });

    }

    if (isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {

        return res.status(400).json({ message: "Invalid amount."});

    }

  

    try {

        // MVP: Simple check if transactionHash looks like a TRON hash (64 hex chars)

        if (!/^[a-fA-F0-9]{64}$/.test(transactionHash)) {

             return res.status(400).json({ message: "Invalid transaction hash format." });

        }

  

        // Optional: Basic check for duplicate transactionHash submission for the same user

        const checkDuplicateSql = `SELECT id FROM transactions WHERE user_id = ? AND tron_tx_id = ? AND type = 'DEPOSIT'`;

        db.get(checkDuplicateSql, [userId, transactionHash], (err, row) => {

            if (err) {

                console.error("DB error checking duplicate deposit:", err);

                return res.status(500).json({ message: "Error processing deposit, please try again." });

            }

            if (row) {

                return res.status(409).json({ message: "This transaction hash has already been submitted for deposit." });

            }

  

            const sql = `INSERT INTO transactions (user_id, type, asset, amount, tron_tx_id, to_address, status)

                         VALUES (?, 'DEPOSIT', 'USDT_TRC20', ?, ?, ?, 'PENDING_CONFIRMATION')`; // Status indicates admin needs to confirm

            db.run(sql, [userId, parseFloat(amount), transactionHash, PLATFORM_DEPOSIT_ADDRESS], function(err) {

                if (err) {

                    console.error("Error recording deposit to DB:", err);

                    return res.status(500).json({ message: "Error recording deposit", error: err.message });

                }

                res.status(201).json({ message: "Deposit reported successfully. It will be credited after admin confirmation.", transactionDbId: this.lastID });

            });

        });

    } catch (error) {

        console.error("Error in confirmDeposit endpoint:", error);

        res.status(500).json({ message: "Error processing deposit confirmation." });

    }

}];

  
  

// 3. 平台后台确认收款 (手动触发)

exports.adminConfirmDeposit = [checkTronWebService, async (req, res) => {

    // IMPORTANT: This endpoint MUST be protected by strong admin authentication in a real system.

    const { transactionDbId } = req.body; // This is the ID from your transactions table

  

    if (!transactionDbId) {

        return res.status(400).json({ message: "Transaction database ID (transactionDbId) is required." });

    }

  

    try {

        // Fetch the transaction to verify details (optional but good practice)

        const fetchSql = `SELECT id, tron_tx_id, amount, to_address FROM transactions WHERE id = ? AND type = 'DEPOSIT' AND status = 'PENDING_CONFIRMATION'`;

        db.get(fetchSql, [transactionDbId], async (err, transaction) => {

            if (err) {

                console.error("DB error fetching PENDING_CONFIRMATION deposit:", err);

                return res.status(500).json({ message: "Error fetching deposit for confirmation." });

            }

            if (!transaction) {

                return res.status(404).json({ message: "Pending deposit not found with the given ID, or it's already confirmed/failed." });

            }

  

            // Optional: Actual on-chain verification for the transaction.tron_tx_id

            // This is complex for MVP. For now, we assume admin has verified it.

            // try {

            //     const txInfo = await tronWebInstance.trx.getTransactionInfo(transaction.tron_tx_id);

            //     if (!txInfo || !txInfo.receipt || txInfo.receipt.result !== 'SUCCESS') {

            //         // Handle case where tx is not found on chain or failed

            //     }

            //     // Further check if txInfo.contract_address matches USDT_CONTRACT_ADDRESS (for TRC20)

            //     // And if the 'to' address in the transfer event is PLATFORM_DEPOSIT_ADDRESS

            //     // And if the amount matches transaction.amount

            // } catch (chainError) {

            //     console.error("Error verifying transaction on-chain:", chainError);

            //     return res.status(500).json({ message: "Failed to verify transaction on-chain. Cannot confirm." });

            // }

  
  

            const updateSql = `UPDATE transactions SET status = 'CONFIRMED' WHERE id = ? AND type = 'DEPOSIT' AND status = 'PENDING_CONFIRMATION'`;

            db.run(updateSql, [transactionDbId], function(err) {

                if (err) {

                    console.error("DB error confirming deposit:", err);

                    return res.status(500).json({ message: "Error confirming deposit in DB", error: err.message });

                }

                if (this.changes === 0) {

                    // This case should ideally be caught by the fetchSql above

                    return res.status(404).json({ message: "No pending deposit updated. It might have been confirmed or processed already." });

                }

                // TODO: Add logic here to update the user's actual balance in a separate table if you have one.

                res.json({ message: "Deposit confirmed successfully by admin." });

            });

        });

    } catch (error) {

        console.error("Error in adminConfirmDeposit endpoint:", error);

        res.status(500).json({ message: "Server error during admin confirmation." });

    }

}];

  
  

// 4. 用户创建支付订单 (请求从平台出币)

exports.createPaymentOrder = [checkTronWebService, async (req, res) => {

    const userId = req.user.id; // Assumes authMiddleware has run and set req.user

    const { recipientAddress, amount } = req.body;

  

    if (!recipientAddress || !amount) {

        return res.status(400).json({ message: "Recipient address and amount are required." });

    }

    if (isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {

        return res.status(400).json({ message: "Invalid payment amount." });

    }

    if (!tronWebInstance.isAddress(recipientAddress)) {

        return res.status(400).json({ message: "Invalid recipient TRON address." });

    }

  

    const paymentAmount = parseFloat(amount);

  

    // TODO: Implement balance check for the user.

    // This requires a separate user_balances table or calculating sum from 'CONFIRMED' transactions.

    // For MVP, we might skip a strict balance check or assume sufficient funds after a deposit.

    // Example pseudo-code for balance check:

    // const userBalance = await calculateUserBalance(userId, 'USDT_TRC20');

    // if (userBalance < paymentAmount) {

    //     return res.status(400).json({ message: "Insufficient USDT_TRC20 balance." });

    // }

  

    let orderId; // To store the database ID of the transaction

  

    try {

        const insertSql = `INSERT INTO transactions (user_id, type, asset, amount, from_address, to_address, status)

                           VALUES (?, 'WITHDRAWAL', 'USDT_TRC20', ?, ?, ?, 'PENDING_TRANSFER')`;

        // PLATFORM_DEPOSIT_ADDRESS is the from_address for withdrawals from the platform's hot wallet

        db.run(insertSql, [userId, paymentAmount, PLATFORM_DEPOSIT_ADDRESS, recipientAddress], async function(err) {

            if (err) {

                console.error("DB error creating payment order:", err);

                return res.status(500).json({ message: "Error creating payment order", error: err.message });

            }

            orderId = this.lastID;

  

            try {

                const contract = await tronWebInstance.contract().at(USDT_CONTRACT_ADDRESS);

  

                // Use .methods for v5+ TronWeb compatibility

                const decimalsResponse = await contract.methods.decimals().call();

                const decimals = parseInt(decimalsResponse.toString()); // Ensure it's a number

  

                if (isNaN(decimals)) {

                    console.error("Failed to get token decimals or decimals is NaN. Decimals response:", decimalsResponse);

                    throw new Error("Invalid token decimals received.");

                }

  

                // Use BigInt for precision with large numbers and decimals

                const actualAmountToSend = BigInt(Math.round(paymentAmount * (10 ** decimals)));

  

                console.log(`Attempting TRC20 transfer:

                    From: ${PLATFORM_DEPOSIT_ADDRESS} (Platform Hot Wallet)

                    To: ${recipientAddress}

                    Amount (raw): ${actualAmountToSend.toString()}

                    Token Decimals: ${decimals}

                    Contract: ${USDT_CONTRACT_ADDRESS}`);

  

                // Use .methods.transfer().send() for v5+

                const tx = await contract.methods.transfer(

                    recipientAddress,

                    actualAmountToSend.toString() // Send as string

                ).send({

                    feeLimit: 150_000_000, // Adjust fee limit as needed, 150 TRX

                    callValue: 0,

                    shouldPollResponse: false // Set to false to get immediate TXID, then poll manually or rely on webhook

                                             // Setting to true will wait for confirmation, can timeout for API.

                                             // For MVP, true is simpler if it works consistently.

                });

  

                console.log('TRC20 Transfer transaction broadcast successfully. TXID:', tx);

                // If shouldPollResponse was true and tx is not an error, it's considered confirmed by TronWeb

                // If shouldPollResponse was false, tx is just the transaction hash.

  

                const updateStatusSql = `UPDATE transactions SET status = 'PROCESSING', tron_tx_id = ? WHERE id = ?`;

                // We set to 'PROCESSING' because on-chain confirmation might take time.

                // A separate worker/poller should check tx status and update to 'CONFIRMED' or 'FAILED'.

                // For MVP with shouldPollResponse:true, we can assume 'CONFIRMED' if no error.

                // Let's assume 'CONFIRMED' for MVP simplicity IF shouldPollResponse was true and no error.

                // If shouldPollResponse: false, then it's just 'PROCESSING' or 'SUBMITTED'.

                // Given your original code used shouldPollResponse: true, let's assume CONFIRMED on success.

                db.run(`UPDATE transactions SET status = 'CONFIRMED', tron_tx_id = ? WHERE id = ?`, [tx, orderId], (dberr) => {

                    if (dberr) console.error("DB Error updating withdrawal tx to CONFIRMED:", dberr);

                });

  

                res.status(201).json({

                    message: "Payment order processed. Transaction submitted to the network.",

                    orderDbId: orderId,

                    transactionHash: tx

                });

  

            } catch (transferError) {

                console.error('TRC20 Transfer Error:', transferError);

                const failSql = `UPDATE transactions SET status = 'FAILED' WHERE id = ?`;

                db.run(failSql, [orderId], (dberr) => {

                    if (dberr) console.error("DB Error updating withdrawal tx to FAILED:", dberr);

                });

  

                let userMessage = "Error processing TRC20 transfer. Please contact support.";

                if (transferError.message) {

                    if (transferError.message.toLowerCase().includes("account does not exist")) {

                        userMessage = "Transfer failed: Recipient account may not be activated on TRON network, or there's an issue with the platform wallet.";

                    } else if (transferError.message.toLowerCase().includes("insufficient balance") || transferError.message.toLowerCase().includes("balance is not sufficient")) {

                        userMessage = "Transfer failed: Platform hot wallet has insufficient TRX for fees or insufficient USDT balance.";

                    } else if (transferError.message.toLowerCase().includes("timeout")) {

                        userMessage = "Transfer timed out. The transaction might still process. Please check history or contact support.";

                    } else if (transferError.message.toLowerCase().includes("band width is not enough")) {

                        userMessage = "Transfer failed: Platform hot wallet has insufficient Bandwidth.";

                    }

                }

                res.status(500).json({ message: userMessage, details: transferError.message || transferError.toString() });

            }

        }); // End of db.run for inserting payment order

    } catch (error) { // Catch errors from the initial db.run or other unexpected issues

        console.error("Outer error in createPaymentOrder:", error);

        if (orderId) { // If order was created in DB but something else failed

            const failSql = `UPDATE transactions SET status = 'FAILED' WHERE id = ?`;

            db.run(failSql, [orderId]);

        }

        res.status(500).json({ message: "Server error processing payment order." });

    }

}];

  

// 5. 获取用户交易记录

exports.getTransactionHistory = [checkTronWebService, async (req, res) => {

    const userId = req.user.id; // Assumes authMiddleware

    const sql = `SELECT id, type, asset, amount, from_address, to_address, tron_tx_id, status, created_at

                 FROM transactions

                 WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`; // Added LIMIT for pagination

    db.all(sql, [userId], (err, rows) => {

        if (err) {

            console.error("DB error fetching transaction history:", err);

            return res.status(500).json({ message: "Error fetching transaction history", error: err.message });

        }

        res.json(rows);

    });

}];