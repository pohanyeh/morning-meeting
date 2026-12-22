const palette={"meeting_order": ["科事務會議", "RRC會議", "VS research meeting", "影像討論", "綜合大會", "Case & Clinical pearls", "Video", "TransPRK教學", "專題演講", "停會"], "meeting_colors": {"科事務會議": "#FFE5A6", "RRC會議": "#FFDEC4", "影像討論": "#D9F5E8", "VS research meeting": "#EAD9FF", "綜合大會": "#FFD6D6", "Case & Clinical pearls": "#D5F5FA", "Video": "#DCEBFF", "TransPRK教學": "#DDF4C7", "專題演講": "#FCE4EF", "停會": "#E5E7EB"}, "doctor_colors": {"A": "#7F1D1D", "B": "#1E3A8A", "C": "#14532D", "D": "#581C87", "E": "#92400E", "F": "#164E63", "G": "#831843", "H": "#334155"}};
export function publishedSchedule(live,meta={}){
 const doctors={...(meta.doctors||{})};const meetings=[];
 for(const [id,x] of live){if(!x||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||x.scheduleVisible===false||x.scheduleCancelled===true||(!x.active&&x.type!=='停會'&&x.scheduleVisible!==true))continue;
  const active=x.active===true,period=active?(Object.prototype.hasOwnProperty.call(x,'period')?x.period:(/^\d{2}:\d{2}–\d{2}:\d{2}$/.test(x.time||'')?(x.time.slice(0,5)<'12:00'?'am':'pm'):null)):null;
  if(active&&x.doctorId&&x.doctorName)doctors[x.doctorId]=x.doctorName;
  meetings.push({meeting_id:id,date:x.date,type:active?x.type:'停會',doctor_id:active?x.doctorId:null,doctor_name:active?x.doctorName:'',period,time:active?x.time:'',expected_attendees:active&&Array.isArray(x.expectedAttendees)?x.expectedAttendees:null,locked:x.locked===true});
 }
 return {...palette,...meta,doctors,meetings:meetings.sort((a,b)=>a.date.localeCompare(b.date)||a.meeting_id.localeCompare(b.meeting_id))};
}
