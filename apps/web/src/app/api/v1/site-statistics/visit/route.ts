import {publicFormPost} from "../../../../../lib/publicFormPost";
export async function POST(request:Request){return publicFormPost(request,"/api/v1/site-statistics/visit");}
