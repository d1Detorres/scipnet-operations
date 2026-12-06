export interface Account {id:string;email:string}
export interface Organization {id:string;name:string;code:string;description:string;status:string;owner:boolean}
export interface Unit {
  id:string;kind:string;name:string;code:string;summary:string;state:string;parent:string|null;clearance:number;position:number;
  details:Record<string,string|number|null>;archived:boolean;
}
export interface Personnel {
  id:string;character:string;callsign:string;status:string;duty:string;clearance:number;department:string|null;division:string|null;
  rank:string|null;facility:string|null;task_force:string|null;visibility:string;biography:string;joined_at:string;
  temporary_clearance:number|null;clearance_until:string|null;
}
export interface Clearance {level:number;position:number;label:string;color:string}
export interface Role {id:string;name:string;permissions:string[]}
export interface Config {
  org:{id:string;name:string;code:string;description:string;rules:string;approval:boolean;visibility:string;accent:string;
    default_clearance:number;default_department:string|null;default_rank:string|null;template:string};
  me:Personnel;owner:boolean;clearances:Clearance[];units:Unit[];permissions:string[];roleCatalog:Role[];
}
export interface RecordRow {
  id:string;title:string;identifier:string;kind:string;state:string;template:string;updated_at:string;created_at:string;version:number;
  clearance:number;mine:boolean;byline:string|null;starts_at:string|null;ends_at:string|null;department:string|null;division:string|null;
  facility:string|null;rank:string|null;task_force:string|null;role:string|null;channel:string|null;personnel_id:string|null;
}
export interface Section {id:string;heading:string;body:string;clearance:number;department:string|null;role:string|null;position:number}
export interface Attachment {id:string;file_name:string;mime:string;section:string|null}
export interface RecordDetail extends RecordRow {
  body:string;details:Record<string,string|number|boolean|null>;sections:Section[];attachments:Attachment[];
  versions:number[];rsvp:string|null;rsvpCount:number|null;votes:Record<string,number>|null;
}
export interface Summary {members:number;onDuty:number;incidents:number;facilities:number;events:number;unread:number;recent:RecordRow[]}
export interface Notice {id:string;record:string|null;category:string;message:string;created_at:string;read_at:string|null}
export interface AuditLine {id:string;target:string|null;action:string;byline:string|null;reason:string;created_at:string;change:object}
export interface Invite {id:string;label:string;max_uses:number|null;uses:number;expires_at:string|null;revoked:boolean;created_at:string;guest_hours:number|null}
export interface SearchHit {id:string;kind:string;title:string;code:string}
export type Payload=Record<string,unknown>;
