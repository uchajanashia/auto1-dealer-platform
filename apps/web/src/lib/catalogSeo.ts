import type {Locale} from "./locale";
import type {CatalogOptions} from "./catalog";
import {catalogHref,defaultFilters,type CatalogFilters} from "./catalogFilters";
import {popularMakes} from "./auto1Content";

// Limit discovery to the same curated makes linked from the homepage.
export function availableMakes(options:CatalogOptions|null) {
  return popularMakes.filter(make=>options?.makes.some(item=>item.name===make));
}
export function makePath(make:string) {
  return "/search?make="+encodeURIComponent(make);
}
export function singleMake(filters:CatalogFilters,error:string|null) {
  return !error && popularMakes.includes(filters.make) && catalogHref(filters)===catalogHref({...defaultFilters(),make:filters.make})
    ? filters.make : null;
}
export function makeCopy(make:string,locale:Locale) {
  return {
    ka:{title:make+" ამერიკიდან",description:"დაათვალიერე "+make+"-ის ავტომობილები ამერიკულ აუქციონებზე. შეადარე მოდელები, გამოშვების წელი და გარბენი. ჩამოყვანის ხარჯების დასათვლელად დაუკავშირდი AUTO1-ს."},
    en:{title:make+" cars from US auctions",description:"Browse "+make+" cars at US auctions. Compare models, years and mileage, then ask AUTO1 about the cost of shipping your choice to Georgia."},
    ru:{title:make+" с аукционов США",description:"Выберите "+make+" на аукционах США. Сравните модели, год выпуска и пробег. В AUTO1 можно узнать стоимость доставки выбранного автомобиля в Грузию."},
  }[locale];
}
