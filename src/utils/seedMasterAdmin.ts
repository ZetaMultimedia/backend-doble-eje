import { USER_ROLE } from "../models/user.model.js";
import { userServices } from "../services/user.service.js";
import { hashPassword, normalizeEmail } from "../useCases/auth.useCases.js";

// Creates the Master Admin from MASTER_ADMIN_EMAIL / MASTER_ADMIN_PASSWORD.
// If the user already exists it is left untouched, so the password is never
// overwritten on restart.
async function seedMasterAdmin() {
	const rawEmail = process.env.MASTER_ADMIN_EMAIL;
	const password = process.env.MASTER_ADMIN_PASSWORD;
	if (!rawEmail || !password) {
		console.warn(
			"MASTER_ADMIN_EMAIL o MASTER_ADMIN_PASSWORD no están configuradas; no se creó el Master Admin",
		);
		return;
	}

	const email = normalizeEmail(rawEmail);
	const existing = await userServices.findByEmail(email);
	if (existing) return;

	await userServices.create({
		firstName: "Master",
		lastName: "Admin",
		email,
		passwordHash: await hashPassword(password),
		isActive: true,
		role: USER_ROLE.MASTER_ADMIN,
	});
	console.log(`Master Admin creado (${email})`);
}

export { seedMasterAdmin };
