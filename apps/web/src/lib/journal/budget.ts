export function bidLimit(values:string[]):number|null{
  const amounts=values.map(v=>v.trim().replace(",","."));
  if(amounts.length!==3||amounts.some(v=>!/^\d{1,9}(\.\d{1,2})?$/.test(v)))return null;
  const [total,costs,reserve]=amounts.map(v=>Math.round(Number(v)*100));
  return (total-costs-reserve)/100;
}
