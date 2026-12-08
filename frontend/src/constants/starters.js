// One-tap starting points for a new project. Picking one names the project and
// tells Verova's first message what the student is working on, so the
// interview starts on-topic instead of with small talk.
//
// `starter` is sent to the AI as context, not shown to the user verbatim.
// Prompt wording is paraphrased; students should check their application
// portal for the exact current text.

export const STARTERS = {
  essay: [
    { label: 'background & identity', title: 'Personal essay: who I am', starter: 'Common App personal essay — a background, identity, interest, or talent so meaningful their application would feel incomplete without it.' },
    { label: 'a challenge or setback', title: 'Personal essay: a setback', starter: 'Common App personal essay — a challenge, setback, or failure they faced, how it affected them, and what they learned.' },
    { label: 'questioning a belief', title: 'Personal essay: a belief I questioned', starter: 'Common App personal essay — a time they questioned or challenged a belief or idea, and what came of it.' },
    { label: 'gratitude', title: 'Personal essay: something I\'m grateful for', starter: 'Common App personal essay — something someone did for them that made them happy or thankful in a surprising way, and how it affected them.' },
    { label: 'personal growth', title: 'Personal essay: how I grew', starter: 'Common App personal essay — an accomplishment, event, or realization that sparked personal growth and a new understanding of themselves or others.' },
    { label: 'gets me lost in time', title: 'Personal essay: what I lose track of time doing', starter: 'Common App personal essay — a topic, idea, or concept they find so engaging they lose track of time, and what or who they turn to when they want to learn more.' },
    { label: 'topic of my choice', title: 'Personal essay', starter: 'Common App personal essay on a topic of their choice.' },
    { label: '“why this college?”', title: 'Why this college', starter: 'A "Why this college?" supplemental essay. Find out which school, then what specifically draws them — classes, people, places, programs — tied to their own experiences.' },
    { label: 'a community I belong to', title: 'Community essay', starter: 'A supplemental essay about a community they belong to and their place or contribution within it.' },
    { label: 'an activity I care about', title: 'Activity essay', starter: 'A short supplemental essay elaborating on one extracurricular activity or work experience.' },
  ],
  'cover letter': [
    { label: 'from a job posting', title: 'Cover letter', starter: 'A cover letter for a specific job. Ask them to paste the job posting (or describe the role and company) first, then interview them about the experiences that match it.' },
    { label: 'internship', title: 'Internship cover letter', starter: 'A cover letter for an internship. Students often have little formal experience — draw out class projects, clubs, part-time jobs, and self-taught skills.' },
    { label: 'first job / part-time', title: 'Part-time job cover letter', starter: 'A short cover letter for a first job or part-time role. Focus on reliability, people skills, and any real examples.' },
  ],
  resume: [
    { label: 'student resume', title: 'Student resume', starter: 'A one-page student resume. Interview them about school, activities, jobs, projects, and skills — one section at a time.' },
  ],
  bio: [
    { label: 'LinkedIn about', title: 'LinkedIn about section', starter: 'A LinkedIn "About" section in their own voice.' },
    { label: 'club / team bio', title: 'Short bio', starter: 'A short bio for a club, team, or program page.' },
  ],
  'email response': [
    { label: 'reply to an email', title: 'Email reply', starter: 'A reply to an email. Ask them to paste the email they received first.' },
  ],
};
