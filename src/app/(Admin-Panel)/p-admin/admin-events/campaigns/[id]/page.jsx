import Link from 'next/link';
import { FaArrowRight } from 'react-icons/fa';
import EventForm from '@/components/admin/events/EventForm';
import SeoSettingsButton from "@/components/admin/seo/SeoSettingsButton";

export const metadata = {
  title: 'ویرایش Collection | پنل مدیریت تنادور',
};

export default async function EditCampaignPage({ params }) {
  const { id } = await params;
  return (
    <div dir="rtl">
      <div className="mb-3 flex justify-end">
        <SeoSettingsButton type="event" id={id} />
      </div>
      <EventForm eventId={id} />
    </div>
  );
}
