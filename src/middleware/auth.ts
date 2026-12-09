import { NextFunction, Request, Response } from "express";
import { DecodedIdToken } from "firebase-admin/auth";
import { eq } from "drizzle-orm";
import { adminAuth } from "../lib/firebase-admin.ts";
import { db } from "../db/index.ts";
import { allowedEmails, users } from "../db/schema.ts";

export const BOOTSTRAP_OWNER_EMAILS = [
  "champakdal@gmail.com",
  "chittabilash@gmail.com",
];

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  isShopAdmin?: boolean;
  userEmail?: string;
}

export async function getOrCreateUser(uid: string, email: string, role: string) {
  const result = await db
    .insert(users)
    .values({
      uid,
      email,
      role,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        role,
      },
    })
    .returning();

  return result[0];
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "অনুমোদিত নয়: অনুগ্রহ করে আবার সাইন ইন করুন।" });
    return;
  }

  const token = authHeader.split("Bearer ")[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const email = (decodedToken.email || "").trim().toLowerCase();
    if (!email || decodedToken.email_verified === false) {
      res.status(403).json({ error: "ভেরিফাইড Google ইমেইল প্রয়োজন।" });
      return;
    }

    const isBootstrapOwner = BOOTSTRAP_OWNER_EMAILS.includes(email);
    if (!isBootstrapOwner) {
      const allowed = await db
        .select()
        .from(allowedEmails)
        .where(eq(allowedEmails.email, email))
        .limit(1);

      if (allowed.length === 0) {
        res.status(403).json({
          error:
            "এই Google অ্যাকাউন্টটি এখনও দোকানের কর্মচারী তালিকায় অনুমোদিত নয়।",
          needsAuthorization: true,
          email,
        });
        return;
      }
    }

    const role = isBootstrapOwner ? "admin" : "staff";
    await getOrCreateUser(decodedToken.uid, email, role);

    req.user = decodedToken;
    req.userEmail = email;
    req.isShopAdmin = isBootstrapOwner;
    next();
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    res.status(401).json({ error: "সেশন যাচাই ব্যর্থ হয়েছে। আবার সাইন ইন করুন।" });
  }
};
