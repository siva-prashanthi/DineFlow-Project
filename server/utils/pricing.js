const DEFAULT_TAX_RATE = 5; // 5% GST
const DEFAULT_SERVICE_CHARGE_RATE = 5; // 5% service charge

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function calculateBillTotals({
  items = [],
  taxRate = DEFAULT_TAX_RATE,
  serviceChargeRate = DEFAULT_SERVICE_CHARGE_RATE,
  discountAmount = 0,
}) {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0)
  );
  const safeTaxRate = Math.max(0, Number(taxRate) || 0);
  const safeServiceRate = Math.max(0, Number(serviceChargeRate) || 0);
  const taxAmount = roundMoney((subtotal * safeTaxRate) / 100);
  const serviceCharge = roundMoney((subtotal * safeServiceRate) / 100);
  const gross = roundMoney(subtotal + taxAmount + serviceCharge);
  const safeDiscount = Math.min(gross, Math.max(0, roundMoney(discountAmount)));
  const totalAmount = roundMoney(Math.max(0, gross - safeDiscount));

  return {
    subtotal,
    taxRate: safeTaxRate,
    taxAmount,
    serviceChargeRate: safeServiceRate,
    serviceCharge,
    discountAmount: safeDiscount,
    totalAmount,
  };
}

module.exports = {
  DEFAULT_TAX_RATE,
  DEFAULT_SERVICE_CHARGE_RATE,
  roundMoney,
  calculateBillTotals,
};
