export function receiptImages(receipt) {
  if (receipt?.imageUrls?.length) return receipt.imageUrls;
  return receipt?.imageUrl ? [receipt.imageUrl] : [];
}

export function receiptRemoval(payment, isDownPayment) {
  if (receiptImages(payment.bankReceipt).length > 1) return "image";
  if (payment.status === "PAID" || payment.bankReceipt?.reviewStatus === "APPROVED") {
    return "keepReceipt";
  }
  return isDownPayment ? "blocked" : "deleteReceipt";
}
