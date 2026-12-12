// api/upload-entry.js

import mongoose from 'mongoose';

const MONGO_URI = process.env.MONGO_URI;
let cachedDb = null;

const connectToDatabase = async () => {
    if (cachedDb && mongoose.connection.readyState === 1) return cachedDb;

    try {
        const db = await mongoose.connect(MONGO_URI);
        cachedDb = db;
        return cachedDb;
    } catch (error) {
        console.error('MongoDB connection error in upload-entry:', error);
        throw new Error('Failed to connect to the database.');
    }
};

const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    ticketCount: { type: Number, required: true, default: 0 },
}, { timestamps: true });
const User = mongoose.models.User || mongoose.model('User', UserSchema);

const EntrySchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userEmail: { type: String, required: true },
    title: { type: String, required: true },
    url: { type: String, required: true },
}, { timestamps: true });
const Entry = mongoose.models.Entry || mongoose.model('Entry', EntrySchema);

export default async function handler(req, res) {
    if (req.method === 'POST') {
        const { title, url, email } = req.body;

        if (!title || !url || !email) {
            return res.status(400).json({ message: 'Missing title, URL, or user email.' });
        }

        try {
            await connectToDatabase();

            const user = await User.findOne({ email });
            if (!user) {
                return res.status(404).json({ message: 'User not found.' });
            }

            const newEntry = await Entry.create({
                userId: user._id,
                userEmail: user.email,
                title,
                url,
            });

            console.log(`Entry uploaded: ${newEntry.title}`);
        } catch (error) {
            console.error('Error processing entry submission:', error);
            return res.status(500).json({ message: 'Failed to save entry.' });
        }
    }

    try {
        await connectToDatabase();

        const leaderboard = await Entry.find({})
            .select('title url userEmail createdAt')
            .sort({ createdAt: -1 });

        return res.status(200).json({ leaderboard });
    } catch (error) {
        console.error('Error fetching leaderboard:', error);
        return res.status(500).json({ message: 'Failed to fetch leaderboard data.' });
    }
}