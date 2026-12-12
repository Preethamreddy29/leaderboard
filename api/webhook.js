// api/webhook.js

import { buffer } from 'micro';
import Stripe from 'stripe';
import mongoose from 'mongoose';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2024-06-20',
});

const MONGO_URI = process.env.MONGO_URI;
let cachedDb = null;

const connectToDatabase = async () => {
    if (cachedDb && mongoose.connection.readyState === 1) return cachedDb;

    try {
        const db = await mongoose.connect(MONGO_URI);
        cachedDb = db;
        return cachedDb;
    } catch (error) {
        console.error('MongoDB connection error in webhook:', error);
        throw new Error('Failed to connect to the database.');
    }
};

const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    ticketCount: { type: Number, required: true, default: 0 },
}, { timestamps: true });
const User = mongoose.models.User || mongoose.model('User', UserSchema);

export const config = {
    api: {
        bodyParser: false,
    },
};

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).end('Method Not Allowed');
    }

    const rawBody = await buffer(req);
    const signature = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    let event;

    try {
        event = stripe.webhooks.constructEvent(
            rawBody,
            signature,
            webhookSecret
        );
    } catch (err) {
        console.error(`Webhook Signature Error: ${err.message}`);
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const userId = session.metadata?.userId;
        const userEmail = session.customer_details?.email;

        try {
            await connectToDatabase();

            const user = userId
                ? await User.findById(userId)
                : await User.findOne({ email: userEmail });

            if (!user) {
                console.error(`User not found for userId: ${userId}, email: ${userEmail}`);
                return res.status(200).json({ received: true });
            }

            user.ticketCount += 1;
            await user.save();

            console.log(`TICKET CREDITED: ${user.email}. New count: ${user.ticketCount}`);
        } catch (dbError) {
            console.error('Database update failed:', dbError);
            return res.status(500).json({ received: false, error: 'Database update failed' });
        }
    }

    return res.status(200).json({ received: true });
}