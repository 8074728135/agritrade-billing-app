import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "agritrade_session";
export const CUSTOMER_COOKIE_NAME = "agritrade_customer_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecretBytes(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "agritrade-dev-jwt-secret-change-in-production-32bytes-min";
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  role: "SELLER";
  sellerId: string;
  phone: string;
  language: "en" | "ta" | "te" | "hi";
}

export interface CustomerSessionPayload {
  role: "CUSTOMER";
  customerId: string;
  sellerId: string;
  phone: string;
  language: "en" | "ta" | "te" | "hi";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function hashOtp(code: string): Promise<string> {
  return bcrypt.hash(code, 10);
}

export async function verifyOtpHash(code: string, hash: string): Promise<boolean> {
  return bcrypt.compare(code, hash);
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function createSessionToken(payload: Omit<SessionPayload, "role">): Promise<string> {
  return new SignJWT({
    role: "SELLER",
    sellerId: payload.sellerId,
    phone: payload.phone,
    language: payload.language,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getAuthSecretBytes());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretBytes());
    if (
      payload.role === "CUSTOMER" ||
      typeof payload.sellerId !== "string" ||
      typeof payload.phone !== "string"
    ) {
      return null;
    }
    const lang = payload.language;
    const validLang = lang === "ta" || lang === "te" || lang === "hi" ? lang : "en";
    return {
      role: "SELLER",
      sellerId: payload.sellerId,
      phone: payload.phone,
      language: validLang,
    };
  } catch {
    return null;
  }
}

export async function createCustomerSessionToken(
  payload: Omit<CustomerSessionPayload, "role">,
): Promise<string> {
  return new SignJWT({
    role: "CUSTOMER",
    customerId: payload.customerId,
    sellerId: payload.sellerId,
    phone: payload.phone,
    language: payload.language,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getAuthSecretBytes());
}

export async function verifyCustomerSessionToken(
  token: string,
): Promise<CustomerSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretBytes());
    if (
      payload.role !== "CUSTOMER" ||
      typeof payload.customerId !== "string" ||
      typeof payload.sellerId !== "string" ||
      typeof payload.phone !== "string"
    ) {
      return null;
    }
    const lang = payload.language;
    const validLang = lang === "ta" || lang === "te" || lang === "hi" ? lang : "en";
    return {
      role: "CUSTOMER",
      customerId: payload.customerId,
      sellerId: payload.sellerId,
      phone: payload.phone,
      language: validLang,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function setCustomerSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CUSTOMER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearCustomerSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CUSTOMER_COOKIE_NAME);
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function getCustomerSessionFromCookies(): Promise<CustomerSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CUSTOMER_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyCustomerSessionToken(token);
}

export async function requireSellerSession() {
  const session = await getSessionFromCookies();
  if (!session) return null;
  const seller = await prisma.seller.findUnique({
    where: { id: session.sellerId },
    select: {
      id: true,
      username: true,
      businessName: true,
      ownerName: true,
      phone: true,
      email: true,
      gstin: true,
      stateCode: true,
      address: true,
      upiId: true,
      bankDetails: true,
      preferredLanguage: true,
      taxMode: true,
      invoicePrefix: true,
      roundOffEnabled: true,
      onboardingCompleted: true,
    },
  });
  return seller;
}

export async function requireCustomerSession() {
  const session = await getCustomerSessionFromCookies();
  if (!session) return null;
  const customer = await prisma.customer.findFirst({
    where: { id: session.customerId, sellerId: session.sellerId },
    select: {
      id: true,
      sellerId: true,
      name: true,
      phone: true,
      email: true,
      gstin: true,
      stateCode: true,
      address: true,
      preferredLanguage: true,
      seller: {
        select: {
          id: true,
          businessName: true,
          phone: true,
          address: true,
          stateCode: true,
          upiId: true,
          taxMode: true,
          roundOffEnabled: true,
        },
      },
    },
  });
  return customer;
}

/**
 * In-memory + DB OTP rate limiter: max 5 OTP requests per phone per 15 minutes.
 */
const otpRequestWindow = new Map<string, number[]>();

export async function checkOtpRateLimit(
  phone: string,
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 5;

  const recentInMem = (otpRequestWindow.get(phone) ?? []).filter((ts) => now - ts < windowMs);
  if (recentInMem.length >= maxRequests) {
    const oldest = recentInMem[0];
    return { allowed: false, retryAfterSec: Math.ceil((windowMs - (now - oldest)) / 1000) };
  }

  const dbCount = await prisma.otpChallenge.count({
    where: {
      phone,
      createdAt: { gte: new Date(now - windowMs) },
    },
  });

  if (dbCount >= maxRequests) {
    return { allowed: false, retryAfterSec: 900 };
  }

  recentInMem.push(now);
  otpRequestWindow.set(phone, recentInMem);
  return { allowed: true };
}
