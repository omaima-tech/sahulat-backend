import mongoose from "mongoose";

let cached = globalThis.__sahulatMongoose;

if (!cached) {
  cached = { conn: null, promise: null };
  globalThis.__sahulatMongoose = cached;
}

export default async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGO_URI?.trim() || process.env.MONGODB_URI?.trim();
  if (!uri) {
    const err = new Error("MONGO_URI is not configured in backend environment variables.");
    err.status = 503;
    throw err;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
      })
      .then((mongooseInstance) => mongooseInstance)
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}
