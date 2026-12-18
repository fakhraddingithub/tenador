const fa = new Intl.NumberFormat("fa-IR");

/** «تحویل داده شده» / «در مسیر» برای یک قلم سفارش؛ با تعداد، اگر بیش از یکی سفارش داده شده باشد. */
export default function DeliveryStatus({ delivery }) {
  if (!delivery) return null;
  const count = (n) => (delivery.quantity > 1 ? `${fa.format(n)} عدد ` : "");
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {delivery.delivered > 0 && (
        <span className="rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">
          {count(delivery.delivered)}تحویل داده شده
        </span>
      )}
      {delivery.inTransit > 0 && (
        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
          {count(delivery.inTransit)}در مسیر
        </span>
      )}
    </div>
  );
}
