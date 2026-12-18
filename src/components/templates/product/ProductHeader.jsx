"use client";
import { motion } from "framer-motion";

// h1Override: H1 ِ پنل سئو؛ خالی = نامِ محصول. h1Hidden: «H1 فقط در کد» — نام از ظاهرِ صفحه برداشته می‌شود.
const ProductHeader = ({ name, shortDescription, logo = null, h1Override = "", h1Hidden = false }) => {
  // تابع هوشمند برای جدا کردن فارسی از انگلیسی و پرانتزها
  const splitName = (text) => {
    if (!text) return { farsi: "", english: "" };
    
    // پیدا کردن اولین جایی که متن انگلیسی یا پرانتز شروع می‌شود
    const match = text.match(/[a-zA-Z\(].*/);
    if (match) {
      const firstPart = text.substring(0, match.index).trim();
      const secondPart = match[0].trim();
      return { farsi: firstPart, english: secondPart };
    }
    return { farsi: text, english: "" };
  };

  const { farsi, english } = splitName(h1Override || name);

  return (
    <div className="mb-6 sm:mb-8 md:mb-10 relative rtl text-right" dir="rtl">
      {/* Product Name + Brand logo — یک ردیف */}
      {/* با H1 ِ پنهان، لوگو تنها عضوِ ردیف است و باید همان سمتِ چپ بماند (justify-end در RTL). */}
      <div className={`mb-4 flex items-start ${h1Hidden ? "justify-end" : "justify-between"} gap-3 sm:gap-4 md:mb-6`}>
      {h1Hidden ? (
        <h1 className="sr-only">{h1Override || name}</h1>
      ) : (
      <motion.h1
        // initial={false} → عنوان با opacity:1 در HTML سرور رندر می‌شود.
        // با initial={{opacity:0}} اگر هیدریشن انجام نشود، عنوان نامرئی می‌ماند.
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="
          latin-digits
          min-w-0
          flex-1
          break-words
          text-[#1a1a1a]
          text-2xl
          sm:text-3xl
          md:text-4xl
          lg:text-5xl
          font-bold
          leading-[1.3]
          md:leading-[1.1]
          tracking-tight
        "
      >
        <span className="block">{farsi}</span>
        {/* فاصله تا متنِ H1 (برای موتورِ جستجو) «ویلسونBlade» نشود؛ span ها block اند و دیده نمی‌شود. */}
        {english && " "}
        {english && (
          <span 
            className="block mt-1 sm:mt-2 text-lg sm:text-3xl
          md:text-4xl
          lg:text-5xl  font-bold" 
            dir="ltr"
          >
            {english}
          </span>
        )}
      </motion.h1>
      )}

        {logo}
      </div>

      {/* Short Description Container — تمام‌عرضِ نام و لوگو */}
      {shortDescription && (
        <motion.div
          // مانند عنوان — توضیح کوتاه نباید تا زمان هیدریشن نامرئی بماند
          initial={false}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="relative"
        >
          {/* تزئین سمت راست (خط عمودی مدرن) */}
          <div className="absolute right-0 top-0 bottom-0 w-[3px] bg-gray-200 md:bg-gray-100 rounded-full" />

          {/* div, not p: the description is HTML that holds its own <p>s. A <p> inside a <p>
              is split by the browser's parser, the DOM no longer matches React's tree, and
              hydration fails (React error #418) — React then re-renders the page on the client. */}
          <div
            className="
              pr-4
              sm:pr-5
              text-sm
              sm:text-base
              md:text-lg
              leading-7
              sm:leading-8
              md:leading-9
              text-gray-500
              font-medium
              max-w-full
              md:max-w-2xl
              lg:max-w-3xl
            "
          >
            <div dangerouslySetInnerHTML={{ __html: shortDescription }} />
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default ProductHeader;
