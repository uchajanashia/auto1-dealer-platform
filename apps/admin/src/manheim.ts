import { ApiError, ListingInput, Status } from "./api";

export type ManheimRun = {
  id: string; state: string; seen: number; stored: number; errorCode: string | null;
  startedAt: string | null; completedAt: string | null;
};
export type ManheimStatus = {
  state: string; credentialConfigured: boolean; credentialVersion: number | null;
  lastValidatedAt: string | null; endpointConfigured: boolean; lastRun: ManheimRun | null;
  inventorySyncState?: string;
  loginAvailable: boolean; loginMode: "PASSWORD" | "UNAVAILABLE"; demoMode: boolean;
  browserReconnectAvailable?: boolean;
  connected: boolean; authExpiresAt: string | null;
  schedule: {enabled:boolean;intervalMinutes:number;nextRunAt:string|null};
};
export type SourceListing = ListingInput & {
  id: string; source: string; externalListingId: string; sourceState: string; revision: number;
  observedAt: string; publicListingId: string | null; publicationStatus: Status | null;
  excluded: boolean; managementRevision: number;
};
export type SourcePage = {items:SourceListing[];total:number;page:number;size:number};

const states:Record<string,string> = {
  UNCONFIGURED:"არ არის დაკავშირებული",READY:"დაკავშირებულია",AUTH_REQUIRED:"საჭიროა ხელახლა შესვლა",DISCONNECTED:"გამორთულია",
  PERMISSION_DENIED:"წვდომა შეზღუდულია",RATE_LIMITED:"მოთხოვნების ლიმიტი",ERROR:"განახლება ვერ შესრულდა",
  QUEUED:"რიგშია",RUNNING:"მიმდინარეობს",COMPLETED:"დასრულებულია",FAILED:"ვერ დასრულდა",
  INTERRUPTED:"შეწყდა",PARTIAL:"ნაწილობრივ შესრულდა",LIMIT_REACHED:"წამოღების ზღვარი მიღწეულია",CANCELLED:"გაუქმებულია",ACTIVE:"აქტიური",
};
export const stateLabel=(value:string)=>states[value] ?? "უცნობი მდგომარეობა";
export const running=(run:ManheimRun|null)=>Boolean(run && ["QUEUED","RUNNING"].includes(run.state));
export const dateLabel=(value:string|null|undefined)=>{
  if(!value)return "ჯერ არ არის";
  const date=new Date(value);
  return Number.isNaN(date.valueOf()) ? "უცნობია" : new Intl.DateTimeFormat("ka-GE",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Tbilisi"}).format(date);
};
export function sourceError(error:unknown):string {
  if(error instanceof ApiError){
    const code=error.code ?? "";
    if(["AUTH_REQUIRED","INVALID_TOKEN","TOKEN_INVALID","UPSTREAM_UNAUTHORIZED"].includes(code))
      return "Manheim-თან ავტორიზაცია ვერ დადასტურდა ან სესია დასრულდა. ხელახლა გაიარეთ ავტორიზაცია.";
    if(["INVALID_LOGIN","LOGIN_FAILED","INVALID_CREDENTIALS"].includes(code))return "Manheim-ის მომხმარებლის სახელი ან პაროლი ვერ დადასტურდა.";
    if(code==="SYNC_BUSY")return "წამოღება ჯერ მიმდინარეობს. დაელოდეთ დასრულებას და სცადეთ ხელახლა.";
    if(code==="RUN_NOT_RETRYABLE")return "ამ წამოღების ხელახლა ცდა აღარ არის შესაძლებელი. განაახლეთ მდგომარეობა და საჭიროების შემთხვევაში დაიწყეთ ახალი წამოღება.";
    if(code==="RUN_NOT_FOUND")return "წამოღების ჩანაწერი ვერ მოიძებნა. განაახლეთ მდგომარეობა.";
    if(code==="ACCOUNT_SCOPE_MISMATCH")return "დაკავშირებული Manheim-ის ანგარიში წინა ანგარიშს არ ემთხვევა. არსებული კავშირი შენარჩუნებულია; შედით იმავე ანგარიშით.";
    if(code==="BROWSER_RECONNECT_INVALID")return "დაკავშირების მცდელობის ვადა დასრულდა. თავიდან დააჭირეთ „კავშირის აღდგენას“.";
    if(code==="BROWSER_RECONNECT_BUSY")return "დაკავშირების მცდელობა უკვე მიმდინარეობს. დაელოდეთ და სცადეთ ხელახლა.";
    if(code==="BROWSER_RECONNECT_UNAVAILABLE")return "Chrome-ით დაკავშირება ამ გარემოში ჯერ არ არის ჩართული. დახმარებისთვის მიმართეთ ტექნიკურ ადმინისტრატორს.";
    if(["PERMISSION_DENIED","UPSTREAM_FORBIDDEN"].includes(code))
      return "Manheim-მა მანქანების წამოღებაზე წვდომა შეზღუდა. საჭიროა კავშირის ან ანგარიშის უფლებების გადამოწმება.";
    if(["UNCONFIGURED","ENDPOINT_NOT_CONFIGURED","ENDPOINT_UNCONFIGURED","CONNECTOR_NOT_CONFIGURED","CONNECTOR_UNCONFIGURED","LOGIN_UNAVAILABLE","CONFIGURATION_REQUIRED"].includes(code))
      return "Manheim-თან დაკავშირება ჯერ არ არის გამართული. დახმარებისთვის მიმართეთ საიტის ტექნიკურ ადმინისტრატორს.";
    if(error.status===429 || code==="RATE_LIMITED")return "Manheim-ის მოთხოვნების ლიმიტი ამოიწურა. მოგვიანებით სცადეთ.";
    if(code==="INVALID_RESPONSE_SIZE")return "Manheim-ის პასუხი ერთ გვერდზე ზედმეტად დიდია. საჭიროა წამომღების გვერდის ზომის შემცირება; არსებული მარაგი შენარჩუნებულია.";
    if(code==="INVALID_RESPONSE" || code.startsWith("INVALID_RESPONSE_"))return "წყაროს პასუხი მოსალოდნელ ფორმატს არ შეესაბამება. საჭიროა მონაცემების ადაპტერის შემოწმება.";
    if(code==="LIMIT_REACHED")return "წამოღების განსაზღვრული ზღვარი მიღწეულია. შედეგი შესაძლოა ნაწილობრივი იყოს.";
    if(code==="UNSTABLE_PAGINATION")return "Manheim-ის გვერდებზე განმეორებითი მანქანები გამოჩნდა. უკვე წამოღებული მარაგი შენარჩუნებულია, მაგრამ სრული წამოღება ვერ დადასტურდა.";
    if(code==="INCOMPLETE_RESPONSE")return "Manheim-მა სრული სია არ დააბრუნა. უკვე წამოღებული მანქანები შენარჩუნებულია; წამოღება ნაწილობრივია.";
    if(code==="INTERRUPTED")return "წამოღება გაჩერების ან სერვისის გადატვირთვისას შეწყდა. შენახული მანქანები შენარჩუნებულია; შეგიძლიათ ხელახლა სცადოთ.";
    if(code==="PROCESS_RESTARTED")return "სერვისის გადატვირთვისას წამოღება შეწყდა. მანამდე შენახული მანქანები შენარჩუნებულია.";
    if(code==="IMPORT_FAILED")return "წამოღება ვერ დასრულდა. მანამდე შენახული მანქანები შენარჩუნებულია; გადაამოწმეთ წყაროს მდგომარეობა.";
    if(error.status===409)return "მონაცემები ან სამუშაოს მდგომარეობა შეიცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა.";
    if(error.status===503 || error.status===502)return "Manheim-ის სერვისი დროებით მიუწვდომელია. მარაგი არ წაშლილა.";
    return error.message;
  }
  return "სერვისთან კავშირი ვერ დამყარდა. სცადეთ ხელახლა.";
}
