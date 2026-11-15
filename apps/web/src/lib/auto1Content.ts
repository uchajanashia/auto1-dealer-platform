import original from "./legacy-auto1-content.json";
import {company} from "./company";
// Owner's source templates and live auto1.ge, checked 2026-11-08.
export const copy = original.ge;
export const positioning = "დაუზიანებელი ავტომობილების პირველი აუქციონი საქართველოში";
export const services = [copy.detailed_text_hand_i4,copy.detailed_text_hand_i5,copy.detailed_text_hand_i6,copy.detailed_text_hand_i7,copy.detailed_text_hand_i8];
export const reasons = [copy.why_us_i1_title,copy.why_us_i2_title,copy.why_us_i3_title];
export const buyingSteps = [
  {title:copy.buy_dream_car_i1,text:copy.buy_dream_car_i1_descr,href:"/search",action:copy.l_quick_search},
  {title:copy.buy_dream_car_i2,text:copy.buy_dream_car_i2_descr,href:"/search",action:copy.l_quick_search},
  {title:copy.buy_dream_car_i3,text:copy.buy_dream_car_i3_descr,href:company.phoneHref,action:copy.l_call},
];
export const popularMakes = ["Land Rover","Kia","Toyota","Jeep","Nissan","Ford","Mercedes-Benz","BMW"];
