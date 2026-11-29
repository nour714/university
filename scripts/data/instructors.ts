export interface SeedInstructorData {
  nationalId: string;
  fullName: string;
  title: string;
  email: string;
  department: string;
  faculty: string;
  courseIds: string[];
}

export const SEED_INSTRUCTORS: SeedInstructorData[] = [
  {
    nationalId: '28805141501224',
    fullName: 'د/ بسمة حسن',
    title: 'مدرس الذكاء الاصطناعي والتعلم العميق',
    email: 'basma.hassan@university.edu.eg',
    department: 'الذكاء الاصطناعي',
    faculty: 'كلية الذكاء الاصطناعي',
    courseIds: ['ai-302'],
  },
  {
    nationalId: '28908221502448',
    fullName: 'د/ فاطمة طلعت',
    title: 'مدرس علوم الحاسب والخوارزميات',
    email: 'fatima.talaat@university.edu.eg',
    department: 'علوم الحاسب',
    faculty: 'كلية الذكاء الاصطناعي',
    courseIds: ['cs-303'],
  },
];
