import {publicFormPost} from "../../../../../lib/publicFormPost";
export async function POST(request:Request){return publicFormPost(request,"/api/v1/analytics/events");}
