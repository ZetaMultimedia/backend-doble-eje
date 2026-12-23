const read = (value: string | undefined) => value?.trim() || undefined;

export const publicPaymentConfig = {
	alias: read(process.env.PAYMENT_ALIAS),
	cbu: read(process.env.PAYMENT_CBU),
	holder: read(process.env.PAYMENT_HOLDER),
	bank: read(process.env.PAYMENT_BANK),
};
