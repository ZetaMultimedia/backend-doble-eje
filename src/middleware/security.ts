import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// Limits brute force on login and register. Each call creates an independent
// limiter with its own counter.
function createAuthRateLimiter(limit = Number(process.env.AUTH_RATE_LIMIT_MAX) || 10) {
	return rateLimit({
		windowMs: FIFTEEN_MINUTES,
		limit,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: {
			message: "Demasiados intentos. Probá de nuevo en unos minutos.",
		},
	});
}

// Limits spam on the public contact form: a few inquiries per hour per IP.
function createContactRateLimiter(limit = Number(process.env.CONTACT_RATE_LIMIT_MAX) || 20) {
	return rateLimit({
		windowMs: ONE_HOUR,
		limit,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		skipFailedRequests: true,
		message: {
			message: "Enviaste demasiadas consultas. Probá de nuevo más tarde.",
		},
	});
}

// Limits automated abuse on the public chatbot: a few messages per hour per IP.
function createChatbotRateLimiter(limit = Number(process.env.CHATBOT_RATE_LIMIT_MAX) || 20) {
	return rateLimit({
		windowMs: ONE_HOUR,
		limit,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: {
			message: "Enviaste demasiados mensajes. Probá de nuevo más tarde.",
		},
	});
}

function createKitRateLimiter(limit = Number(process.env.KIT_RATE_LIMIT_MAX) || 60) {
	return rateLimit({
		windowMs: ONE_HOUR,
		limit,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: {
			valid: false,
			errors: [{ code: "RATE-LIMIT", message: "Demasiadas validaciones. Probá nuevamente más tarde." }],
		},
	});
}

export { createAuthRateLimiter, createChatbotRateLimiter, createContactRateLimiter, createKitRateLimiter };
