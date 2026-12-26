import DiscountRuleEditor from "@/components/admin/discounts/DiscountRuleEditor";

export const metadata = { title: "ویرایش قانون تخفیف | پنل مدیریت تنادور" };

export default async function EditDiscountRulePage({ params }) {
  const { ruleId } = await params;
  return <DiscountRuleEditor ruleId={ruleId} />;
}
