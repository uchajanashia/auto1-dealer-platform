import type {Locale} from "./locale";

export const pageCopy = {
  services: {
    ka:["ავტომობილის ჩამოყვანა ამერიკიდან საქართველოში","გაიგე, როგორ შეარჩიო და შეიძინო მანქანა ამერიკულ აუქციონზე, რა ხარჯები გაითვალისწინო და როგორ დაგეხმარება AUTO1 საქართველოში მის ჩამოყვანაში."],
    en:["Car imports from the USA to Georgia","Learn how to choose and buy a car at a US auction, what costs to plan for and how AUTO1 can help arrange delivery to Georgia."],
    ru:["Доставка автомобилей из США в Грузию","Узнайте, как выбрать и купить автомобиль на аукционе США, какие расходы учесть и как AUTO1 поможет организовать доставку в Грузию."],
  },
  contact: {
    ka:["კონტაქტი და ოფისის მისამართი თბილისში","გჭირდება დახმარება მანქანის შერჩევაში ან ამერიკიდან ჩამოყვანაში? ნახე AUTO1-ის ტელეფონი, ელფოსტა და თბილისის ოფისის მისამართი."],
    en:["Contact our Tbilisi office","Need help choosing a car or shipping it from the US to Georgia? Find the AUTO1 phone number, email address and Tbilisi office location."],
    ru:["Контакты и адрес офиса в Тбилиси","Нужна помощь с выбором автомобиля или доставкой из США в Грузию? Здесь вы найдёте телефон, электронную почту и адрес офиса AUTO1 в Тбилиси."],
  },
  about: {
    ka:["ავტომობილების შერჩევა და იმპორტი თბილისში","გაიცანი AUTO1-ის გუნდი თბილისში. ნახე, როგორ გეხმარებით ავტომობილის შერჩევაში, ისტორიის შემოწმებასა და ამერიკიდან საქართველოში გადაზიდვაში."],
    en:["Our car import team in Tbilisi","Meet AUTO1 in Tbilisi. Learn how our team helps you compare cars at US auctions, check their history and arrange delivery to Georgia."],
    ru:["Наша команда по импорту автомобилей в Тбилиси","Познакомьтесь с командой AUTO1 в Тбилиси. Узнайте, как мы помогаем выбрать машину на аукционе США, проверить историю и организовать доставку в Грузию."],
  },
  blog: {
    ka:["ავტობლოგი — აუქციონები, იმპორტი და ავტოსიახლეები","რა ღირს მანქანის ჩამოყვანა ამერიკიდან? წაიკითხე ავტოსიახლეები, შეადარე ელექტრომობილები და ჰიბრიდები და გაიგე, როგორ შეამოწმო ლოტი ყიდვამდე."],
    en:["Car news and US auction guides for Georgia","Read the latest model news and learn how to compare US auction cars, check an EV battery and calculate shipping and import costs to Georgia."],
    ru:["Как выбрать автомобиль и проверить VIN","Узнайте, что можно выяснить по VIN, на что обратить внимание на фотографиях автомобиля и как сравнить объявления перед покупкой."],
  },
  brands: {
    ka:["ავტომობილები მარკისა და მოდელის მიხედვით","აირჩიე მარკა და მოდელი, ნახე ამერიკული აუქციონების განცხადებები და შეადარე ავტომობილების გამოშვების წელი, გარბენი და კომპლექტაცია."],
    en:["Browse cars by make and model","Choose a make and model to explore US auction listings. Compare model years, mileage and vehicle specifications before you buy."],
    ru:["Каталог автомобилей по маркам и моделям","Выберите марку и модель, чтобы посмотреть автомобили на аукционах США. Сравните год выпуска, пробег и комплектацию перед покупкой."],
  },
  search: {
    ka:["ამერიკული აუქციონების ავტომობილების კატალოგი","მოძებნე მანქანა VIN კოდით, მარკით ან მოდელით. შეადარე ამერიკული აუქციონების ავტომობილების ფოტოები, გარბენი და ტექნიკური მონაცემები."],
    en:["US auction car catalog","Search US auction cars by VIN, make or model. Compare photos, mileage and specifications, and contact AUTO1 about delivery to Georgia."],
    ru:["Каталог автомобилей с аукционов США","Ищите автомобили по VIN, марке или модели. Сравните фотографии, пробег и характеристики машин с аукционов США и узнайте условия доставки в Грузию."],
  },
};
export function pageMetadata(page:keyof typeof pageCopy,locale:Locale) {
  const [title,description]=pageCopy[page][locale];
  return {title,description};
}
export const importGuide = {
  ka:["რა ღირს მანქანის ჩამოყვანა ამერიკიდან?","ხარჯის დასათვლელად გამოგვიგზავნე განცხადების ბმული ან VIN კოდი და მოგვწერე, სად გინდა მანქანის მიღება. ცალ-ცალკე გადაამოწმე შესყიდვის ფასი, აუქციონის საკომისიო, აშშ-ში პორტამდე ტრანსპორტირება და საზღვაო გადაზიდვა. დააზუსტე, შედის თუ არა შეთავაზებაში დაზღვევა, განბაჟება და საბოლოო მისამართამდე მიტანა.","მოითხოვე ხარჯების გათვლა","როგორ შევარჩიო მანქანა?","ჩამოყვანის პირობები"],
  en:["How much does it cost to import a car from the US?","Send us the listing link or VIN and your delivery destination. Ask for the purchase price, auction fee, transport to the US port and ocean freight separately. Check whether the quote includes insurance, customs clearance and delivery to your address.","Request a cost estimate","How do I choose a car?","Import and delivery"],
  ru:["Сколько стоит привезти автомобиль из США?","Пришлите ссылку на объявление или VIN и укажите место доставки. Уточните отдельно цену покупки, сбор аукциона, перевозку до порта в США и морскую доставку. Спросите, входят ли в расчёт страхование, таможенное оформление и доставка до вашего адреса.","Запросить расчёт","Как выбрать автомобиль?","Условия доставки"],
};
