// Questions, polytechnics and course suggestions. Field keys must match FIELDS in apps-script/Code.gs.
window.INTEL = {
  // Apps Script web app URL (ends in /exec). Empty = trial: entries stay on the device.
  writeUrl: 'https://script.google.com/macros/s/AKfycbzD8Ao4SUjVm9l0L2NdmQ9hEAIn1Akj7aDIog5lzH0woNZ2fEm5wKnezHFUAaKX0xsI/exec',
  polys: [
    { id: 'NP', name: 'Ngee Ann' },
    { id: 'NYP', name: 'Nanyang' },
    { id: 'RP', name: 'Republic' },
    { id: 'TP', name: 'Temasek' },
  ],
  // Engineering courses in the MOE 2027 JAE booklet. Suggestions only: anything can be typed.
  courses: {
    NP: ['Aerospace Engineering', 'Biomedical Engineering', 'Common Engineering Programme', 'Electrical Engineering', 'Electronic & Computer Engineering', 'Engineering Science', 'Mechanical Engineering', 'Mechatronics & Robotics', 'Offshore & Sustainable Engineering'],
    NYP: ['Advanced & Digital Manufacturing', 'Aerospace Engineering', 'AI & Data Engineering', 'AI Robotics', 'Biomedical Engineering', 'Cloud Engineering', 'Common Engineering Programme', 'Electronic & Computer Engineering', 'Sustainability in Engineering with Business'],
    RP: ['Aerospace Engineering', 'Common Engineering Programme', 'Electrical & Electronic Engineering', 'Engineering', 'Mobility & Robotic Systems'],
    TP: ['Aerospace Electronics', 'Aerospace Engineering', 'Biomedical Engineering', 'Common Engineering Programme', 'Electrical & Electronic Engineering', 'Mechatronics'],
  },
  // type: course | text | long | number | rate | one | many. The first field of each category is required.
  cats: [
    { id: 'booth', icon: '🏫', label: 'Diploma / School Booth', short: 'Booth', tint: 1, fields: [
      { k: 'subject', type: 'course', q: 'Diploma or school' },
      { k: 'infoShown', type: 'rate', q: 'Info shown at the booth', ends: ['Poor', 'Excellent'] },
      { k: 'infoSpoken', type: 'rate', q: 'Info after speaking with staff / student', ends: ['Poor', 'Excellent'] },
      { k: 'understand', type: 'one', q: 'Did it help you understand the course?', opts: ['Yes', 'Partly', 'No'] },
      { k: 'infoTypes', type: 'many', q: 'Info shared', opts: ['Modules', 'Entry requirements', 'Career', 'University', 'Internship', 'Others'] },
      { k: 'infoDetails', type: 'long', q: 'Details of the info shared' },
      { k: 'experience', type: 'long', q: 'How was the experience at the booth?' },
    ] },
    { id: 'tour', icon: '🚶', label: 'Facility Tour / School Visit', short: 'Tour', tint: 2, fields: [
      { k: 'subject', type: 'course', q: 'Tour or school' },
      { k: 'frequency', type: 'text', q: 'How often do tours run?', hint: 'e.g. every 30 min' },
      { k: 'groupSize', type: 'number', q: 'Group size' },
      { k: 'activities', type: 'long', q: 'Tour activities' },
      { k: 'interest', type: 'rate', q: 'Interest / engagement level', ends: ['Low', 'High'] },
    ] },
    { id: 'talk', icon: '🎤', label: 'Talk / Workshop', short: 'Talk', tint: 3, fields: [
      { k: 'subject', type: 'text', q: 'Talk or workshop title' },
      { k: 'infoDetails', type: 'long', q: 'Info shared' },
      { k: 'crowd', type: 'number', q: 'Crowd size (estimate)' },
      { k: 'interest', type: 'rate', q: 'Interest / engagement level', ends: ['Low', 'High'] },
    ] },
    { id: 'unique', icon: '✨', label: 'Unique Activity', short: 'Activity', tint: 4, fields: [
      { k: 'subject', type: 'text', q: 'Activity' },
      { k: 'activities', type: 'long', q: 'What did you take part in?' },
      { k: 'infoDetails', type: 'long', q: 'Info shared' },
      { k: 'interest', type: 'rate', q: 'Interest / engagement level', ends: ['Low', 'High'] },
    ] },
    { id: 'diff', icon: '🎯', label: 'Differentiating Factor', short: 'Compare', tint: 5, fields: [
      { k: 'subject', type: 'course', q: 'Diploma or school' },
      { k: 'spokeTo', type: 'many', q: 'Who did you ask?', opts: ['Student', 'Lecturer'] },
      { k: 'difference', type: 'long', q: 'How is it different from other polys, especially SP?' },
      { k: 'usp', type: 'long', q: 'Unique selling points' },
    ] },
  ],
};
