type Pair = [string, string]
type Guide = {
  category: Pair
  title: Pair
  intro: Pair
  prompts: Pair[]
  answer: Pair
  faq: [Pair, Pair]
  related: string[]
  example?: [string, Record<string, unknown>]
}
export const guides: Record<string, Guide> = {
  paziresh24: {
    category: ['سلامت', 'Health'],
    title: ['جست‌وجوی پزشک و نشانی مطب', 'Find doctors and clinic addresses'],
    intro: [
      'با اتصال پذیرش ۲۴ به دستیار تیمیفی، پزشکان یک شهر را با نام یا تخصص پیدا کن. اگر چند پزشک هم‌نام‌اند، مشخصات پروفایل، تخصص و نشانی مطب را کنار هم ببین.',
      'Use Paziresh24 in Timifi to find doctors in Iran by specialty, city or name. Compare public profiles, qualifications and clinic addresses when doctors share a name.',
    ],
    prompts: [
      [
        'سه متخصص پوست در تهران پیدا کن و لینک پروفایل هر کدام را کنار نشانی مطب بگذار.',
        'Find three dermatologists in Tehran and pair each profile link with a clinic address.',
      ],
      [
        'در پذیرش۲۴ دنبال پزشکانی با نام «احمدی» در شیراز بگرد. تخصص هر کدام را هم بنویس.',
        'Find doctors named Ahmadi in Shiraz on Paziresh24 and list their specialties.',
      ],
    ],
    answer: [
      'در جست‌وجوی اول نام، تخصص، نشانی موجود و لینک پروفایل برمی‌گردد. برای پزشک منتخب، دستیار می‌تواند نشانی‌های دیگر و شمارهٔ نظام پزشکی را هم در صورت درج در پروفایل بخواند. نام یا تخصص و شهر کافی است. اطلاعات بیمار را در جست‌وجو ننویس.',
      'A search returns names, specialties, available addresses and profile links. Timifi can then look up additional addresses and the medical registration number if listed. Search with a specialty or name and city, without patient details.',
    ],
    faq: [
      ['آیا می‌توانم با این اتصال نوبت بگیرم؟', 'Can I book an appointment?'],
      [
        'این اتصال مستقل فقط اطلاعات عمومی را می‌خواند. برای دیدن زمان‌های خالی و ثبت نوبت، لینک پزشک را در پذیرش۲۴ باز کن.',
        'This independent connector reads public information only. Follow the doctor’s profile link to Paziresh24 to check times and book.',
      ],
    ],
    example: ['paziresh24_search_doctors', { query: 'پوست', city: 'tehran', limit: 3 }],
    related: ['behtarino', 'aparat'],
  },
  aparat: {
    category: ['ویدئو و آموزش', 'Video & learning'],
    title: ['جست‌وجوی ویدئوهای فارسی', 'Search Persian videos'],
    intro: [
      'موضوعی را که می‌خواهی یاد بگیری به تیمیفی بگو. دستیار در آپارات جست‌وجو می‌کند و برای انتخاب بین ویدئوها، مدت، نام کانال و لینک تماشا را کنار هم می‌گذارد.',
      'Find public Persian tutorials on Aparat from a Timifi chat. Compare duration, channel and watch links before choosing which video to open.',
    ],
    prompts: [
      [
        'سه ویدئوی مقدماتی آموزش پایتون در آپارات پیدا کن و از کوتاه به بلند بچین.',
        'Find three beginner Python tutorials on Aparat and sort them by duration.',
      ],
      [
        'از میان همین نتایج، توضیحات ویدئوهایی را که دربارهٔ نصب پایتون هستند بخوان.',
        'Check which of those videos mention installation in their descriptions.',
      ],
    ],
    answer: [
      'جست‌وجو حداکثر ده نتیجه در هر درخواست می‌آورد. با انتخاب یک لینک، توضیح منتشرشده، دسته‌بندی و در صورت وجود تاریخ انتشار و تعداد بازدید همان ویدئو را بگیر.',
      'Request up to ten search results. Choose a watch link to read the published description, category and, where available, upload date and views.',
    ],
    faq: [
      ['آیا تیمیفی صدای ویدئو را به متن تبدیل می‌کند؟', 'Does this connector transcribe videos?'],
      [
        'اطلاعات از عنوان و توضیحات عمومی می‌آید. این ابزار فایل ویدئو را دانلود نمی‌کند و به محتوای گفتار دسترسی ندارد.',
        'Results come from public video metadata. The connector does not download media or listen to the audio.',
      ],
    ],
    example: ['aparat_search_videos', { query: 'آموزش پایتون', limit: 3 }],
    related: ['technolife', 'digikala'],
  },
  behtarino: {
    category: ['خدمات محلی', 'Local services'],
    title: ['پیدا کردن کسب‌وکارهای نزدیک', 'Find local businesses'],
    intro: [
      'در تیمیفی نام شهر، محله و خدمتی را که لازم داری بنویس. با اتصال بهترینو می‌توانی فهرست کسب‌وکارهای مرتبط را بررسی کنی و اطلاعات چند گزینه را کنار هم ببینی.',
      'Give Timifi a city, neighborhood and type of service. Behtarino lets you explore business listings and compare the details of several local providers.',
    ],
    prompts: [
      [
        'چند آموزشگاه موسیقی در محلهٔ یوسف‌آباد تهران پیدا کن.',
        'Find music schools in the Yousef Abad neighborhood of Tehran.',
      ],
      [
        'اطلاعات همین آموزشگاه‌ها و قیمت‌های اعلام‌شدهٔ کلاس‌ها را مقایسه کن.',
        'Compare these schools and any published class prices.',
      ],
    ],
    answer: [
      'دستیار ابتدا شهر و دستهٔ خدمات را با فهرست بهترینو تطبیق می‌دهد. بعد از جست‌وجو می‌تواند صفحهٔ هر کسب‌وکار را جداگانه بخواند و قیمت خدمات منتشرشده را مقایسه کند.',
      'Timifi matches the city and service category against Behtarino’s directory. It can then retrieve individual listings and compare published service prices.',
    ],
    faq: [
      ['چرا برای بعضی کسب‌وکارها قیمت نمی‌بینم؟', 'Why do some businesses have no prices?'],
      [
        'قیمت فقط وقتی برمی‌گردد که کسب‌وکار آن را در بهترینو منتشر کرده باشد. برای مبلغ نهایی یا رزرو با خود مجموعه هماهنگ کن.',
        'Prices appear only when published on Behtarino. Confirm the final amount and availability with the business.',
      ],
    ],
    example: ['lookup_cities', { q: 'تهران' }],
    related: ['neshan', 'paziresh24'],
  },
  digikala: {
    category: ['خرید', 'Shopping'],
    title: ['مقایسهٔ قیمت و نظر خریداران', 'Compare prices and buyer feedback'],
    intro: [
      'با MCP دیجی‌کالا در تیمیفی، مدل دقیق کالا را پیدا کن، پیشنهاد فروشنده‌ها را مقایسه کن و قبل از خرید ببین کاربران دربارهٔ دوام و کیفیت محصول چه نوشته‌اند.',
      'Search Digikala in Timifi by product model, compare seller offers and check what buyers say about quality and durability before making a purchase.',
    ],
    prompts: [
      [
        'دو هدفون بی‌سیم تا سه میلیون تومان در دیجی‌کالا پیدا کن و تفاوت باتری و وزنشان را بگو.',
        'Compare battery life and weight for two wireless headphones on Digikala under three million tomans.',
      ],
      [
        'برای همین مدل‌ها تاریخچهٔ قیمت را ببین و ایرادهای پرتکرار در نظر خریداران را خلاصه کن.',
        'Check price history for these models and summarize recurring buyer complaints.',
      ],
    ],
    answer: [
      'برای مقایسهٔ دقیق‌تر، رنگ، ظرفیت یا کد مدل را مشخص کن. دستیار می‌تواند شناسهٔ همان کالا را از نتیجه بردارد و سابقهٔ قیمت و بازخورد خریداران را جداگانه بررسی کند.',
      'Specify the exact color, storage size or model code. Timifi can use the product ID from a matching result to retrieve the price history and buyer feedback for that listing.',
    ],
    faq: [
      ['چرا ممکن است قیمت نهایی با نتیجه فرق کند؟', 'Why might the checkout price differ?'],
      [
        'هر فروشنده می‌تواند قیمت و موجودی متفاوتی داشته باشد. موقع خرید، مدل و فروشندهٔ انتخابی و هزینهٔ ارسال را دوباره در دیجی‌کالا ببین.',
        'Stock and pricing vary by seller. Check the selected variant, seller and delivery fees on Digikala before checkout.',
      ],
    ],
    example: ['search_products', { query: 'هدفون بی سیم' }],
    related: ['technolife', 'aparat'],
  },
  technolife: {
    category: ['خرید', 'Shopping'],
    title: ['جست‌وجو و مقایسهٔ کالای دیجیتال', 'Compare phones and electronics'],
    intro: [
      'با اتصال تکنولایف در تیمیفی، گوشی، لپ‌تاپ یا لوازم جانبی را با بودجه و برند دلخواه پیدا کن. مشخصات نسخه‌های مختلف یک مدل و نظر کاربران را پیش از انتخاب بررسی کن.',
      'Find phones, laptops and accessories on Technolife by brand and budget. Ask Timifi to compare variants and read product reviews before you choose.',
    ],
    prompts: [
      [
        'در تکنولایف دو گوشی با حافظهٔ ۲۵۶ گیگ پیدا کن و نمایشگر و دوربینشان را مقایسه کن.',
        'Find two 256 GB phones on Technolife and compare screens and cameras.',
      ],
      [
        'کدام مدل در پیشنهادهای ویژهٔ تکنولایف هست؟ نظر کاربران دربارهٔ باتری را هم بگو.',
        'Check the current deals for these models and summarize reviews about battery life.',
      ],
    ],
    answer: [
      'بعد از جست‌وجوی کالا، کد محصول امکان مقایسهٔ دقیق نسخه‌ها را می‌دهد. برای بررسی یک تخفیف، نام فروشنده و مشخصات همان نسخه را با صفحهٔ پیشنهادها تطبیق بده.',
      'Product codes distinguish variants that share a marketing name. To check a deal, match the seller and specifications to the item shown on the offers page.',
    ],
    faq: [
      ['می‌شود قیمت را با دیجی‌کالا مقایسه کرد؟', 'Can I compare with Digikala?'],
      [
        'هر دو اتصال را در تنظیمات تیمیفی روشن کن و کد مدل، ظرفیت و گارانتی را در سؤال بنویس تا تفاوت نسخه‌ها مشخص باشد.',
        'Enable both connections in Timifi. Include model code, storage and warranty so the assistant can identify differences between listings.',
      ],
    ],
    example: ['search_products', { query: 'گوشی سامسونگ' }],
    related: ['digikala', 'aparat'],
  },
  tsetmc: {
    category: ['بورس', 'Equities'],
    title: ['تابلوی معاملات و سابقهٔ نمادهای بورس', 'Tehran stock quotes and trading history'],
    intro: [
      'با اتصال بورس تهران (TSETMC) در تیمیفی، نام شرکت را به نماد معاملاتی برسان، تابلوی همان نماد را بخوان و حجم و قیمت معاملات را در چند روز مقایسه کن.',
      'Use TSETMC in Timifi to match company names to Tehran stock symbols, inspect a trading snapshot and compare prices and volumes across sessions.',
    ],
    prompts: [
      [
        'نماد فولاد را پیدا کن و آخرین قیمت معامله و قیمت پایانی را جدا بنویس.',
        'Find the symbol فولاد and show the last trade and closing price separately.',
      ],
      [
        'حجم معاملات پنج روز کاری اخیر این نماد را با تاریخ هر روز جدول کن.',
        'Show dated trading volumes for its last five sessions.',
      ],
    ],
    answer: [
      'زمان آخرین داده و نام دقیق نماد را در پاسخ بخواه. در کنار تابلوی هر سهم، خلاصهٔ بازار و سابقهٔ شاخص‌ها هم قابل دریافت است. برای گزارش خود شرکت از کدال استفاده کن.',
      'Ask for the instrument name and the timestamp of the latest record. Market summaries and index history are also available. Use Codal for the company’s own announcements.',
    ],
    faq: [
      ['این ابزار پرتفوی شخصی من را می‌بیند؟', 'Does this show my personal holdings?'],
      [
        'داده‌ها از تابلوی عمومی بازار می‌آیند. اتصال به حساب کارگزاری، ماندهٔ دارایی یا ثبت سفارش در این ابزار وجود ندارد.',
        'The connector reads public market data. It has no brokerage login, personal balances or order placement.',
      ],
    ],
    example: ['search_symbols', { query: 'فولاد' }],
    related: ['codal', 'ifb', 'fipiran'],
  },
  codal: {
    category: ['گزارش شرکت‌ها', 'Disclosures'],
    title: ['جست‌وجو و خواندن اطلاعیه‌های کدال', 'Search company disclosures'],
    intro: [
      'با MCP کدال در تیمیفی، ناشر را با نام شرکت یا نماد پیدا کن و گزارش فعالیت ماهانه، صورت‌های مالی یا اطلاعیهٔ مجمع را از میان نامه‌های منتشرشده بخوان.',
      'Find an issuer by company name or symbol and use Timifi to locate Codal monthly reports, financial statements and meeting notices.',
    ],
    prompts: [
      [
        'آخرین گزارش فعالیت ماهانهٔ فولاد در کدال را با دورهٔ گزارش و شماره پیگیری پیدا کن.',
        'Find the latest monthly report for فولاد with its reporting period and tracking number.',
      ],
      [
        'بررسی کن برای همان دوره اصلاحیه‌ای منتشر شده یا نه و تاریخ انتشار هر نامه را بنویس.',
        'Look for amendments covering the same period and list publication dates.',
      ],
    ],
    answer: [
      'شمارهٔ پیگیری، نامهٔ دقیق را از بین گزارش‌های مشابه مشخص می‌کند. از تیمیفی بخواه متن همان نامه را بخواند و تاریخ انتشار را از پایان دورهٔ مالی جدا کند.',
      'A tracking number identifies the relevant letter among similar reports. Ask Timifi to read that letter and separate the publication date from the end of the financial period.',
    ],
    faq: [
      [
        'کجا تغییر قیمت نماد را در روز انتشار گزارش ببینم؟',
        'Where can I check prices on the publication date?',
      ],
      [
        'اتصال بورس تهران را هم فعال کن تا دستیار بتواند تاریخ اطلاعیه را با سابقهٔ معاملات همان نماد تطبیق بدهد.',
        'Enable TSETMC as well to match the disclosure date to trading history for the same instrument.',
      ],
    ],
    example: ['lookup_publishers', { query: 'فولاد' }],
    related: ['tsetmc', 'ifb'],
  },
  fipiran: {
    category: ['صندوق‌های سرمایه‌گذاری', 'Investment funds'],
    title: ['جست‌وجو و مقایسهٔ صندوق‌های سرمایه‌گذاری', 'Find and compare investment funds'],
    intro: [
      'با اتصال فیپیران به تیمیفی، صندوق‌ها را بر اساس دسته‌بندی پیدا کن و اطلاعات، مدیر صندوق و سابقهٔ هر گزینه را کنار هم بخوان. جست‌وجوی سهام و داده‌های شاخص هم در دسترس است.',
      'Use Fipiran in Timifi to explore Iranian funds by category and compare their managers, profiles and historical records. The connector also covers equities and indices.',
    ],
    prompts: [
      [
        'در فیپیران صندوق‌های طلا را پیدا کن و نام و مدیر هر صندوق را کنار هم بنویس.',
        'Find gold funds on Fipiran and list each fund with its manager.',
      ],
      [
        'برای دو صندوق اول، تاریخ شروع و پایان داده‌های ماه گذشته را مقایسه کن.',
        'Compare the first and last available dates for the first two funds last month.',
      ],
    ],
    answer: [
      'پس از شناسایی صندوق، تیمیفی با شمارهٔ اختصاصی آن سابقه را می‌خواند. برای مقایسه، تاریخ مشترک دو سری را مشخص کن تا جدیدترین رکورد یک صندوق با رکورد قدیمی دیگری مقایسه نشود.',
      'Timifi reads each fund’s history using its fund number. Specify a shared date range to avoid comparing one fund’s latest record with an older observation for another.',
    ],
    faq: [
      ['اگر نام چند صندوق شبیه باشد چه کنم؟', 'What if several fund names look alike?'],
      [
        'نام کامل، گروه و مدیر صندوق را بررسی کن. برای پرسش بعدی شمارهٔ همان صندوق را از نتایج انتخاب کن.',
        'Check the full name, category and manager. Use the matching fund number in the next request.',
      ],
    ],
    example: ['list_fund_categories', {}],
    related: ['tsetmc', 'ifb', 'tgju'],
  },
  ifb: {
    category: ['بازار سرمایه', 'Capital markets'],
    title: ['اوراق، عرضه‌ها و رویدادهای فرابورس ایران', 'Iran Fara Bourse instruments and offerings'],
    intro: [
      'با MCP فرابورس ایران (IFB) در تیمیفی، اوراق را با نماد یا نام ناشر پیدا کن. عرضه‌ها، توقف نمادها، منحنی بازده و سابقهٔ قیمت را از همین گفتگو بررسی کن.',
      'Search Iran Fara Bourse by symbol or issuer with Timifi. Explore offerings, trading halts, yield curves and historical prices in a single conversation.',
    ],
    prompts: [
      [
        'نمادهای اخزا را در فرابورس جست‌وجو کن و تاریخ سررسید موارد پیدا شده را بیاور.',
        'Search IFB for اخزا instruments and show the maturities available for each match.',
      ],
      [
        'آخرین عرضه‌های اعلام‌شده را همراه تاریخ و نام ناشر فهرست کن.',
        'List recently announced offerings with dates and issuers.',
      ],
    ],
    answer: [
      'از بین نمادهای مشابه، شناسهٔ ورقهٔ موردنظر را انتخاب کن. تیمیفی می‌تواند جزئیات و قیمت‌های آن را جداگانه بخواند یا گزارشی از توقف نمادها و رویدادهای شرکت‌ها بیاورد.',
      'Choose an instrument identifier from similar matches. Timifi can read its details and prices or retrieve exchange notices, halts and corporate actions.',
    ],
    faq: [
      ['اطلاعیهٔ فرابورس با نامهٔ کدال چه فرقی دارد؟', 'Where should I look for issuer reports?'],
      [
        'برای عرضه و وضعیت معاملات از ابزارهای فرابورس استفاده کن. برای خواندن گزارش منتشرشدهٔ خود ناشر، اتصال کدال را هم روشن کن.',
        'Check IFB for offerings and trading status. Enable Codal for reports filed by the issuer.',
      ],
    ],
    example: ['search_instruments', { query: 'اخزا' }],
    related: ['codal', 'tsetmc', 'fipiran'],
  },
  tgju: {
    category: ['طلا و ارز', 'Gold & currency'],
    title: ['قیمت طلا، سکه و ارز با TGJU', 'Gold, coin and currency prices'],
    intro: [
      'با اتصال شبکهٔ اطلاع‌رسانی طلا، سکه و ارز به تیمیفی، نرخ یک بازار مشخص را از TGJU بگیر یا سابقهٔ همان شاخص را در چند تاریخ مقایسه کن.',
      'Ask Timifi to retrieve gold, coin and exchange rates from TGJU. Match a specific instrument before comparing its historical quotes across dates.',
    ],
    prompts: [
      [
        'قیمت هر گرم طلای ۱۸ عیار و سکهٔ امامی را با واحد و ساعت آخرین به‌روزرسانی بگو.',
        'Show 18-karat gold per gram and the Emami coin with units and latest timestamps.',
      ],
      [
        'قیمت همین سکه را با آخرین نرخ ثبت‌شدهٔ هفتهٔ قبل مقایسه کن.',
        'Compare that coin with its last recorded quote from the previous week.',
      ],
    ],
    answer: [
      'تیمیفی ابتدا نوع سکه، عیار یا بازار ارز را مشخص می‌کند. در پاسخ، واحد پول و زمان ثبت را کنار عدد بخواه. اگر نرخ یک روز موجود نباشد می‌توانی آخرین تاریخ دارای داده را بپرسی.',
      'Specify the coin type, gold purity or currency market. Ask for the currency unit and timestamp beside each quote. If a date is missing, request the closest earlier record.',
    ],
    faq: [
      ['چطور قیمت ریال و تومان را اشتباه نگیرم؟', 'How do I distinguish rials and tomans?'],
      [
        'از دستیار بخواه واحد ثبت‌شده در منبع را حفظ کند و در صورت نیاز مبلغ تبدیل‌شده به تومان را در ستون جدا نشان بدهد.',
        'Ask for the original unit from TGJU and a separate column for any converted amount in tomans.',
      ],
    ],
    example: ['find_instruments', { query: 'سکه' }],
    related: ['nobitex', 'fipiran'],
  },
  nobitex: {
    category: ['رمزارز', 'Crypto'],
    title: ['قیمت رمزارز و دفتر سفارش‌های نوبیتکس', 'Crypto prices and order books'],
    intro: [
      'با MCP نوبیتکس در تیمیفی، بازارهای رمزارز را پیدا کن، معاملات اخیر و سفارش‌های عمومی را ببین و داده‌های قیمت یک جفت‌ارز را در بازهٔ موردنظر بخوان.',
      'Explore Nobitex markets in Timifi, inspect public orders and recent trades, and check historical prices for a specific trading pair.',
    ],
    prompts: [
      [
        'بازارهای بیت‌کوین نوبیتکس را پیدا کن و واحد قیمت هر کدام را بگو.',
        'Find Bitcoin markets on Nobitex and show the quote unit for each.',
      ],
      [
        'برای بازار بیت‌کوین به تتر، بهترین قیمت خرید و فروش را از دفتر سفارش‌ها بخوان.',
        'Read the best bid and ask from the Bitcoin to Tether order book.',
      ],
    ],
    answer: [
      'نام رمزارز و بازار مبنا را با هم مشخص کن. آخرین معامله، سفارش‌های باز و داده‌های تاریخی از ابزارهای متفاوت می‌آیند و ممکن است زمان ثبتشان یکسان نباشد.',
      'Identify both base and quote currencies. The latest trade, open orders and historical candles are separate records and can have different timestamps.',
    ],
    faq: [
      ['آیا برآورد معامله سفارشی در حساب من ثبت می‌کند؟', 'Does estimating a trade place an order?'],
      [
        'خیر. برآورد با داده‌های عمومی بازار انجام می‌شود. این اتصال به کیف پول یا سفارش‌های شخصی تو دسترسی ندارد.',
        'No. Estimates use public market data. The connector cannot access your wallet or personal orders.',
      ],
    ],
    example: ['list_markets', { query: 'BTC' }],
    related: ['tgju', 'tsetmc'],
  },
  neshan: {
    category: ['نقشه', 'Maps'],
    title: ['وضعیت اتصال نقشه و جست‌وجوی مکان', 'Map connector status'],
    intro: [
      'اتصال نشان برای پیدا کردن مکان‌ها روی نقشه در نظر گرفته شده و هنوز در تیمیفی فعال نیست. تا زمان فعال شدن، برای جست‌وجوی کسب‌وکار در شهر و محله می‌توانی از بهترینو استفاده کنی.',
      'The Neshan map connector is pending activation in Timifi. For local business discovery by city and neighborhood, try Behtarino in the meantime.',
    ],
    prompts: [],
    answer: [
      'وقتی دسترسی نشان برقرار و ابزارها بررسی شوند، فهرست قابلیت‌ها و روش استفاده در همین صفحه نمایش داده می‌شود.',
      'Capabilities and setup instructions will appear here once access is active and the tools have been verified.',
    ],
    faq: [
      ['آیا الان می‌توان برای نشان کلید گرفت؟', 'Can I get a Neshan key now?'],
      [
        'هنوز امکان صدور کلید یا اجرای جست‌وجوی نشان وجود ندارد. وضعیت اتصال را در فهرست ابزارهای تیمیفی ببین.',
        'Keys and map queries are currently unavailable. Check the Timifi catalog for activation status.',
      ],
    ],
    related: ['behtarino', 'paziresh24'],
  },
}
