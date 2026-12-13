import {Ranking} from "../../components/Discovery";
import {getLocale} from "../../lib/requestLocale";
import {localizedMetadata} from "../../lib/localizedMetadata";
export const dynamic="force-dynamic";
export async function generateMetadata(){
 const locale=await getLocale();
 return localizedMetadata({title:{ka:"ყველაზე ძებნადი ავტომობილები",en:"Most searched cars",ru:"Популярные автомобили"}[locale],
 description:{ka:"გაიგე, რომელ მოდელებს ეძებენ AUTO1-ზე ბოლო 30 დღის განმავლობაში და შეადარე აქტიური განცხადებები.",en:"Compare current listings for the models searched most on AUTO1 in the last 30 days.",ru:"Сравните объявления по самым популярным моделям на AUTO1 за 30 дней."}[locale],alternates:{canonical:"/popular"}});
}
export default function Popular(){return <Ranking/>;}
