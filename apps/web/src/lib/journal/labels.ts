export const topics = {
  comparison:{ka:"შედარება",en:"Comparisons",ru:"Сравнения"},
  news:{ka:"სიახლეები",en:"News",ru:"Новости"},
  import:{ka:"ჩამოყვანა",en:"Import",ru:"Импорт"},
  auction:{ka:"აუქციონი",en:"Auctions",ru:"Аукционы"},
  electric:{ka:"ელექტრო და ჰიბრიდი",en:"EVs & hybrids",ru:"Электромобили"},
  checks:{ka:"შემოწმება",en:"Checks",ru:"Проверка"},
  choice:{ka:"შერჩევა",en:"Buying",ru:"Выбор"},
};
export type Topic=keyof typeof topics;
export const labels={
  ka:{heading:"ავტობლოგი",all:"ყველა",search:"მოძებნე სტატია",read:"წაიკითხე სტატია",home:"მთავარი",more:"ამავე თემაზე",empty:"ასეთი სტატია ვერ მოიძებნა",reset:"ყველას ნახვა",back:"ყველა სტატია",source:"წყარო",image:"საილუსტრაციო ფოტო",by:"AUTO1-ის რედაქცია",navigation:"გვერდის მდებარეობა",section:"თემები",count:"სტატიების რაოდენობა",updated:"განახლდა"},
  en:{heading:"Car journal",all:"All",search:"Search articles",read:"Read article",home:"Home",more:"Related reading",empty:"No articles found",reset:"Show all",back:"All articles",source:"Source",image:"Illustrative photo",by:"AUTO1 editorial team",navigation:"Breadcrumb",section:"Topics",count:"Article count",updated:"Updated"},
  ru:{heading:"Автоблог",all:"Все",search:"Найти статью",read:"Читать статью",home:"Главная",more:"Читайте также",empty:"Статей не найдено",reset:"Показать все",back:"Все статьи",source:"Источник",image:"Иллюстрация",by:"Редакция AUTO1",navigation:"Навигация",section:"Темы",count:"Количество статей",updated:"Обновлено"}
};
export type StoryCard={slug:string;topic:Topic;title:string;category:string;description:string;image:string;alt:string;modified?:string;dateLabel?:string};
export function formatDate(iso:string,locale:string) {
  return new Intl.DateTimeFormat(locale,{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Tbilisi"}).format(new Date(iso));
}
