export type ExportEnquiry={id:string;name:string;phone:string;subject:string;message:string;listingTitle:string|null};
export type CrmRow={id:string;name:string;phone:string;source:string;interest:string;shortened:boolean};
export function normalizeCrmPhone(value:string){let phone=value.trim().replace(/[\s().-]/g,"");if(phone.startsWith("00"))phone="+"+phone.slice(2);if(/^5\d{8}$/.test(phone))phone="+995"+phone;if(!/^\+?[1-9]\d{6,14}$/.test(phone))return null;return phone.replace(/^\+/,"");}
// Quoting alone does not prevent spreadsheet formulas. Numeric-only phones remain valid for CRM normalization.
export function protectSpreadsheetCell(value:string){return /^[\s\uFEFF]*[=+@-]/.test(value)||/^[\t\r\n]/.test(value)?"'"+value:value;}
const csvCell=(value:string)=>'"'+protectSpreadsheetCell(value).replaceAll('"','""')+'"';
export function prepareCrmExport(items:ExportEnquiry[]){
  if(items.length>20)throw new Error("Only the selected current page may be exported.");
  const rows:CrmRow[]=[],issues:{id:string;reason:string}[]=[],seen=new Set<string>();
  for(const item of items){
    const name=protectSpreadsheetCell(item.name);if(!name.trim()||name.trim().length>120){issues.push({id:item.id,reason:"სახელი CRM-ის 120-სიმბოლოიან ზღვარს არ შეესაბამება."});continue;}
    const phone=normalizeCrmPhone(item.phone);if(!phone){issues.push({id:item.id,reason:"ტელეფონი CRM-ის ფორმატს არ შეესაბამება — მიუთითეთ ქვეყნის კოდი."});continue;}
    if(seen.has(phone)){issues.push({id:item.id,reason:"იგივე ტელეფონის რამდენიმე მოთხოვნაა მონიშნული. აირჩიეთ ერთი."});continue;}seen.add(phone);
    const parts=["AUTO1 მოთხოვნა: "+item.id,item.listingTitle?"ავტომობილი: "+item.listingTitle:"",item.subject?"თემა: "+item.subject:"",item.message?"შეტყობინება: "+item.message:""];
    const full=parts.filter(Boolean).join("\n"),shortened=full.length>500,interest=shortened?full.slice(0,499)+"…":full;
    rows.push({id:item.id,name,phone,source:"auto1.ge",interest,shortened});
  }
  const csv="\uFEFFname,phone,source,interest\r\n"+rows.map(row=>[row.name,row.phone,row.source,row.interest].map(csvCell).join(",")).join("\r\n")+"\r\n";
  return {rows,issues,csv,shortened:rows.filter(row=>row.shortened).length};
}
