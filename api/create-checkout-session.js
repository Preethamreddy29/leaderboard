// api/create-checkout-session.js

import Stripe from 'stripe';
import mongoose from 'mongoose';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2024-06-20',
});

const MONGO_URI = process.env.MONGO_URI;
let cachedDb = null;

const connectToDatabase = async () => {
    if (cachedDb && mongoose.connection.readyState === 1) {
        return cachedDb;
    }

    try {
        const db = await mongoose.connect(MONGO_URI);
        cachedDb = db;
        return cachedDb;
    } catch (error) {
        console.error('MongoDB connection error:', error);
        throw new Error('Failed to connect to the database.');
    }
};

const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    ticketCount: { type: Number, required: true, default: 0 },
}, { timestamps: true });
const User = mongoose.models.User || mongoose.model('User', UserSchema);

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method !== 'POST') {
        if (req.method === 'OPTIONS') {
            return res.status(200).end();
        }
        return res.status(405).json({ message: 'Method Not Allowed' });
    }

    const userEmail = "testuser@challenge.com";

    try {
        await connectToDatabase();
        let user = await User.findOne({ email: userEmail });

        if (!user) {
            user = await User.create({ email: userEmail, ticketCount: 0 });
        }

        const origin = req.headers.origin || `https://${req.headers.host}`;

        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            payment_method_types: ['card'],
            line_items: [
                {
                    price: process.env.CHALLENGE_PRICE_ID,
                    quantity: 1,
                },
            ],
            success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}&email=${userEmail}`,
            cancel_url: `${origin}/`,
            customer_email: userEmail,
            metadata: { userId: user._id.toString() },
        });

        return res.status(200).json({ url: session.url });
    } catch (error) {
        console.error('Stripe session creation failed:', error);
        return res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
}