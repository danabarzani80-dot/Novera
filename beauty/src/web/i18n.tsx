import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ku';
// [English, Kurdish (Badini)]
const D: Record<string, [string, string]> = {
  app_tag: ['Beauty Center', 'سەنتەرێ جوانیێ'],
  dashboard: ['Dashboard', 'داشبۆرد'], new_sale: ['New sale', 'فرۆتنا نوی'], sales: ['Sales', 'فرۆتن'],
  customers: ['Customers', 'کڕیار'], services: ['Services', 'خزمەتگوزاری'], staff: ['Staff', 'کارمەند'],
  inventory: ['Inventory', 'کۆگە'], expenses: ['Expenses', 'خەرجی'], reports: ['Reports', 'ڕاپۆرت'],
  audit: ['Audit log', 'تۆمارا گوهۆڕینان'], settings: ['Settings', 'ڕێکخستن'], my: ['My work', 'کارێ من'],
  logout: ['Sign out', 'دەرکەفتن'], search: ['Search…', 'لێگەڕیان…'], save: ['Save', 'پاشەکەفت'], cancel: ['Cancel', 'پاشگەزبوون'],
  add: ['Add', 'زێدەکرن'], edit: ['Edit', 'دەستکاری'], close: ['Close', 'گرتن'], actions: ['Actions', 'کردار'], loading: ['Loading…', 'بارکرن…'],
  name: ['Name', 'ناڤ'], phone: ['Phone', 'تەلەفۆن'], notes: ['Notes', 'تێبینی'], date: ['Date', 'بەروار'], amount: ['Amount', 'بڕ'],
  price: ['Price', 'نرخ'], qty: ['Qty', 'ژمارە'], total: ['Total', 'کۆی گشتی'], category: ['Category', 'جۆر'], description: ['Description', 'وەسف'],
  status: ['Status', 'دۆخ'], from: ['From', 'ژ'], to: ['To', 'بۆ'], none: ['Nothing yet', 'هێشتا چ نینە'], all: ['All', 'هەمی'],
  iqd: ['IQD', 'د.ع'],
  // auth
  forgot: ['Forgot password?', 'پەیڤا نهێنی ژبیرکر؟'],
  recover_title: ['Set a new password', 'پەیڤا نهێنی یا نوی دانە'],
  recover_need_pos: ['Only the business owner can do this. Sign in to the Novera POS as admin in this browser, then come back here. Staff: ask the owner to reset your password in Staff.', 'تنێ خودانێ کاری دشێت ڤێ بکەت. ل ڤێ براوزەرێ وەک ئەدمین بچە د سیستەمێ نوڤێرا POS دا، پاشان ڤەگەڕە ئێرە. کارمەند: داخوازێ ژ خودانی بکەن پەیڤا نهێنی ل بەشێ کارمەندان بگوهۆڕیت.'],
  recover_as: ['Signed in to the POS as', 'ل POS چوویە ژوور وەک'],
  account: ['Account', 'هەژمار'], recover_pw: ['New password', 'پەیڤا نهێنی یا نوی'],
  recover_done: ['Password changed. Sign in with the new password.', 'پەیڤا نهێنی هاتە گوهۆڕین. ب پەیڤا نوی بچە ژوور.'],
  back: ['Back', 'زڤڕین'],
  reminders: ['Reminders', 'بیرهێنان'], rem_due: ['Due now', 'دەمێ وێ هاتی'], rem_upcoming: ['Next 14 days', '١٤ ڕۆژێن بێت'], rem_sent: ['Sent / skipped', 'هاتینە هنارتن / هێلان'],
  rem_hint: ['Tap WhatsApp: the message opens ready on the center\'s phone — press send there. It is then marked as sent.', 'ل سەر WhatsApp بدە: نامە ئامادە ل سەر مۆبایلا سەنتەری ڤەدبیت — ل وێرێ بنێرە. پاشان وەک هنارتی دهێتە نیشانکرن.'],
  rem_due_on: ['Due', 'دەم'], rem_days_late: ['days late', 'ڕۆژ دەرەنگ'], rem_last: ['Last visit', 'دوماهیک سەرەدان'],
  rem_whatsapp: ['WhatsApp', 'WhatsApp'], rem_no_phone: ['No phone number', 'ژمارە نینە'], rem_skip: ['Skip', 'هێلان'], rem_skip_reason: ['Why skip this reminder?', 'بۆچی ڤێ بیرهێنانێ دهێلی؟'],
  rem_mark_sent: ['Mark sent', 'هنارتی'], rem_none_due: ['No reminders due. 🌸', 'چ بیرهێنان نینن. 🌸'], rem_status_sent: ['Sent', 'هاتە هنارتن'], rem_status_skipped: ['Skipped', 'هاتە هێلان'],
  rem_banner: ['customers are due for their next visit', 'کڕیار دەمێ سەرەدانا وان یا داهاتی هاتییە'], rem_open: ['Open reminders', 'بیرهێنانان ڤەکە'],
  next_visit: ['Next visit in (days)', 'سەرەدانا داهاتی پشتی (ڕۆژ)'], next_visit_hint: ['0 = no reminder', '٠ = بێ بیرهێنان'], reminder_on: ['Reminder on', 'بیرهێنان ل'],
  reminder_sender: ['Center\'s WhatsApp number (messages are sent from this)', 'ژمارەیا WhatsAppا سەنتەری (نامە ژ ڤێ دهێنە هنارتن)'],
  reminder_sender_hint: ['Open the reminders on the phone or computer where this number\'s WhatsApp is signed in.', 'بیرهێنانان ل وی مۆبایل یان کۆمپیوتەری ڤەکە یێ WhatsAppا ڤێ ژمارێ تێدا ڤەکری.'],
  send_from: ['Send from the center\'s WhatsApp', 'ژ WhatsAppا سەنتەری بنێرە'],
  reminder_settings: ['Next-visit reminders', 'بیرهێنانا سەرەدانا داهاتی'], reminder_days_default: ['Default days until next visit', 'ڕۆژێن ئاسایی هەتا سەرەدانا داهاتی'],
  reminder_message: ['WhatsApp message', 'نامەیا WhatsApp'], reminder_message_hint: ['{name} = customer, {service} = services, {business} = center name, {date} = last visit', '{name} = کڕیار، {service} = خزمەتگوزاری، {business} = ناڤێ سەنتەری، {date} = دوماهیک سەرەدان'],
  remove_customer: ['Remove customer', 'لابرنا کڕیاری'], confirm_remove_customer: ['Remove this customer? If she has past sales they are kept in the reports and she is only hidden.', 'ڤی کڕیاری لاببەی؟ ئەگەر فرۆتنێن بەرێ هەبن د ڕاپۆرتان دا دمینن و تنێ دهێتە ڤەشارتن.'],
  customer_deleted: ['Customer deleted.', 'کڕیار هاتە ژێبرن.'], customer_archived: ['Customer hidden. Her past sales stay in the reports.', 'کڕیار هاتە ڤەشارتن. فرۆتنێن وێ یێن بەرێ د ڕاپۆرتان دا دمینن.'],
  sign_in: ['Sign in', 'چوونەژوور'], username: ['Username', 'ناڤێ بکارهێنەری'], password: ['Password', 'پەیڤا نهێنی'],
  setup_title: ['Create the owner account', 'هەژمارا خودانی دروست بکە'],
  setup_hint: ['First start: create your own owner account. There are no ready-made accounts.', 'دەستپێکا ئێکێ: هەژمارا خودانی بۆ خۆ دروست بکە. چ هەژمارێن ئامادە نینن.'],
  full_name: ['Full name', 'ناڤێ تەمام'], create: ['Create', 'دروستکرن'], pw_hint: ['At least 8 characters', 'کێمتر نە ژ ٨ پیتان'],
  // dashboard
  this_month: ['This month', 'ئەڤ هەیڤە'], vs_last: ['vs last month', 'بەراورد دگەل هەیڤا بۆری'], revenue: ['Revenue', 'داهات'],
  expenses_k: ['Expenses', 'خەرجی'], net_profit: ['Net profit', 'قازانجا پاقژ'], gross_profit: ['Gross profit', 'قازانجا گشتی'],
  cash_collected: ['Cash collected', 'پارەیێ وەرگرتی'], outstanding: ['Owed by customers', 'قەرزێ کڕیاران'], total_customers: ['Customers', 'کڕیار'],
  new_customers: ['new this month', 'نوی ئەڤ هەیڤە'], visits: ['Visits', 'سەردان'], today_sales: ['Today', 'ئەڤرۆ'],
  rev_vs_exp: ['Revenue vs expenses – last 30 days', 'داهات و خەرجی – ٣٠ ڕۆژێن داوی'], top_services: ['Top services this month', 'باشترین خزمەتگوزاری ئەڤ هەیڤە'],
  staff_perf: ['Staff performance this month', 'کارێ کارمەندان ئەڤ هەیڤە'], low_stock: ['Low stock', 'کۆگە یا کێم'], expiring: ['Expiring soon', 'نێزیکی بەسەرچوونێ'],
  recent_sales: ['Recent sales', 'دوماهیک فرۆتن'], view_all: ['View all', 'هەمی ببینە'], profit: ['Profit', 'قازانج'], cogs: ['Cost of products used', 'تێچوونا کەرەستەیان'],
  // sale
  customer: ['Customer', 'کڕیار'], walk_in: ['Walk-in (no name)', 'بێ ناڤ'], choose_customer: ['Choose customer', 'کڕیاری هەلبژێرە'],
  new_customer: ['New customer', 'کڕیارێ نوی'], add_service: ['Add service', 'خزمەتگوزاری زێدە بکە'], add_product: ['Add product', 'کاڵا زێدە بکە'],
  done_by: ['Done by', 'ئەنجامدەر'], subtotal: ['Subtotal', 'کۆ'], discount: ['Discount', 'داشکاندن'], paid_now: ['Paid now', 'نوکە هاتە دان'],
  remaining: ['Left to pay', 'ماوە'], method: ['Method', 'ڕێکا دانێ'], cash: ['Cash', 'کاش'], card: ['Card', 'کارت'], transfer: ['Transfer', 'ڤەگوهاستن'],
  complete_sale: ['Complete sale', 'فرۆتنێ تەمام بکە'], sale_done: ['Sale saved', 'فرۆتن هاتە پاشەکەفتکرن'], empty_cart: ['Add a service or product', 'خزمەتگوزاری یان کاڵا زێدە بکە'],
  in_stock: ['in stock', 'لە کۆگەیێ'], number: ['No.', 'ژمارە'], items: ['Items', 'ناڤەڕۆک'], by: ['By', 'ژ لایێ'],
  void: ['Cancel sale', 'هەلوەشاندن'], voided: ['Cancelled', 'هەلوەشیای'], completed: ['Completed', 'تەمام'], void_reason: ['Reason for cancelling', 'ئەگەرێ هەلوەشاندنێ'],
  // customers
  spent: ['Spent', 'خەرجکری'], last_visit: ['Last visit', 'دوماهیک سەردان'], balance: ['Balance owed', 'قەرز'], gender: ['Gender', 'ڕەگەز'],
  female: ['Female', 'مێ'], male: ['Male', 'نێر'], birth_date: ['Date of birth', 'ڕۆژا ژدایکبوونێ'], preferences: ['Preferences', 'حەزکری'], cust_services: ['Services', 'خزمەتگوزاری'], cust_services_hint: ['Tap the services this customer comes for', 'ل سەر وان خزمەتگوزاریان بدە یێن ئەڤ کڕیارە بۆ دهێت'], no_services_yet: ['No services yet — add them in Services.', 'هێشتا چ خزمەتگوزاری نینن — ل بەشێ خزمەتگوزاریان زێدە بکە.'],
  take_payment: ['Take payment', 'پارە وەربگرە'], payments: ['Payments', 'پارەدان'], history: ['History', 'مێژوو'], since: ['Customer since', 'کڕیار ژ'],
  // services
  duration: ['Minutes', 'خولەک'], uses_products: ['Products used each time', 'کەرەستەیێن هەر جارەکێ'], add_use: ['Add product', 'کەرەستە زێدە بکە'],
  service_cost: ['Cost of products', 'تێچوونا کەرەستەیان'], archive: ['Remove', 'لابرن'], confirm_archive: ['Remove this? Past records stay.', 'لابرن؟ تۆمارێن بۆری دمینن.'],
  // staff
  position: ['Position', 'پۆست'], salary: ['Monthly salary', 'مووچەیێ هەیڤانە'], start_date: ['Start date', 'دەستپێکرن'],
  pay_salaries: ['Pay salaries (cash)', 'دانا مووچەیان (کاش)'], pay_salaries_hint: ['Records one cash salary expense per staff member for the month. Anyone already paid that month is skipped.', 'بۆ هەر کارمەندەکێ ئێک خەرجیا مووچەیێ تۆمار دکەت. یێن هاتینە دان دهێنە پشتگوهکرن.'],
  month: ['Month', 'هەیڤ'], paid_to: ['Paid', 'هاتە دان'], users: ['User accounts', 'هەژمارێن بکارهێنەران'], role: ['Role', 'ڕۆل'],
  owner: ['Owner', 'خودان'], manager: ['Manager', 'بەرپرس'], receptionist: ['Receptionist', 'پێشوازی'], employee: ['Employee', 'کارمەند'],
  linked_staff: ['Linked staff member', 'کارمەندێ گرێدای'], active: ['Active', 'چالاک'], disabled: ['Disabled', 'ڕاگرتی'], new_password: ['New password (leave empty to keep)', 'پەیڤا نهێنیا نوی (ڤالا بهێلە)'],
  services_done: ['Services done', 'خزمەتگوزاریێن ئەنجامدای'], revenue_brought: ['Revenue brought', 'داهاتێ ئینای'],
  // inventory
  product: ['Product', 'کاڵا'], unit: ['Unit', 'یەکە'], cost: ['Cost', 'تێچوون'], stock: ['Stock', 'کۆگە'], reorder: ['Reorder at', 'داخوازی دەمێ'],
  expiry: ['Expiry', 'بەسەرچوون'], value: ['Value', 'بها'], for_sale: ['For sale', 'بۆ فرۆتنێ'], use_only: ['Use in services only', 'تنێ بۆ خزمەتگوزاریان'],
  opening_stock: ['Opening stock', 'کۆگەیا دەستپێکێ'], receive: ['Receive stock', 'وەرگرتنا کاڵایان'], supplier: ['Supplier', 'دابینکەر'], invoice_no: ['Invoice no.', 'ژمارا فاکتوورێ'],
  count: ['Stock count', 'ژمارتنا کۆگەیێ'], counted: ['Counted', 'ژمێردرای'], reason: ['Reason', 'ئەگەر'], purchases: ['Purchases', 'کڕین'], moves: ['History', 'مێژوو'],
  stock_value: ['Stock value', 'بهایێ کۆگەیێ'],
  // expenses
  add_expense: ['Add expense', 'خەرجی زێدە بکە'], for_staff: ['Staff (for salary)', 'کارمەند (بۆ مووچەیێ)'], cancel_expense: ['Cancel expense', 'هەلوەشاندنا خەرجیێ'],
  // reports
  pnl: ['Profit & loss', 'قازانج و زیان'], gross_sales: ['Sales before discount', 'فرۆتن بەری داشکاندنێ'], stock_loss: ['Stock loss (counts)', 'زیانا کۆگەیێ'],
  stock_purchases: ['Stock bought (cash out)', 'کڕینا کاڵایان'], unpaid_period: ['Unpaid from these sales', 'نەهاتیە دان ژ ڤان فرۆتنان'], by_month: ['By month', 'ب هەیڤان'],
  by_service: ['By service / product', 'ب خزمەتگوزاری / کاڵا'], by_method: ['Cash by method', 'پارە ب ڕێکا دانێ'], year: ['Year', 'ساڵ'], debtors: ['Customers who owe', 'کڕیارێن قەرزدار'],
  margin: ['Margin', 'ڕێژا قازانجێ'],
  // audit/settings
  action: ['Action', 'کار'], details: ['Details', 'وردەکاری'], user: ['User', 'بکارهێنەر'], business_name: ['Business name', 'ناڤێ کارگەهێ'],
  expense_categories: ['Expense categories (one per line)', 'جۆرێن خەرجیێ (هەر ڕێزەکێ ئێک)'], service_categories: ['Service categories (one per line)', 'جۆرێن خزمەتگوزاریێ (هەر ڕێزەکێ ئێک)'],
  backup: ['Download backup', 'داگرتنا پاشەکەفتێ'], change_password: ['Change password', 'گوهۆڕینا پەیڤا نهێنی'], current_password: ['Current password', 'پەیڤا نهێنیا نوکە'],
  saved: ['Saved', 'هاتە پاشەکەفتکرن'], no_staff_link: ['Your account is not linked to a staff member. Ask the owner.', 'هەژمارا تە ب کارمەندەکێ ڤە نەگرێدایە. ژ خودانی بپرسە.'],
  money_note: ['Amounts in IQD, in steps of 250', 'بڕ ب دینار، هەنگاڤ ٢٥٠'],
};

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string }>(null as any);
export const useI18n = () => useContext(Ctx);
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => { try { return (localStorage.getItem('lang') as Lang) || 'en'; } catch { return 'en'; } });
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ku' ? 'rtl' : 'ltr'; }, [lang]);
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem('lang', l); } catch { /* ignore */ } };
  const t = (k: string) => D[k]?.[lang === 'ku' ? 1 : 0] ?? k;
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}
