import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const INSTRUCTOR_NATIONAL_ID = '28805141501224'; // د/ بسمة حسن (AI302)
const INSTRUCTOR_PASSWORD = 'Student@2026';
const STUDENT_NATIONAL_ID = '20230814000000'; // عبد الرحمن خالد (enrolled in AI302)
const STUDENT_INITIAL_PW = 'Student@2026';
const STUDENT_UPDATED_PW = 'DoctorE2EStudent2026!';

async function loginStudentDeterministically(page: Page) {
  await page.goto('/login');
  await page.locator('#loginIdentifier').fill(STUDENT_NATIONAL_ID);
  await page.locator('#loginPassword').fill(STUDENT_INITIAL_PW);
  await page.locator('button[type="submit"]').click();

  // Wait for either leaving /login or a non-empty form validation alert (not Next.js route announcer)
  await Promise.race([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 10000 }),
    page
      .locator('form [role="alert"]')
      .filter({ hasText: /\S/ })
      .waitFor({ state: 'visible', timeout: 10000 }),
  ]).catch(() => undefined);

  if (page.url().includes('/login')) {
    await page.locator('#loginIdentifier').fill(STUDENT_NATIONAL_ID);
    await page.locator('#loginPassword').fill(STUDENT_UPDATED_PW);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 });
  }

  if (page.url().includes('/account/change-password')) {
    await page.locator('#changeCurrentPassword').fill(STUDENT_INITIAL_PW);
    await page.locator('#changeNewPassword').fill(STUDENT_UPDATED_PW);
    await page.locator('#changeConfirmPassword').fill(STUDENT_UPDATED_PW);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(#.*)?$/, { timeout: 15000 });
  }
}

async function logoutStudent(page: Page, isMobile: boolean) {
  if (isMobile) {
    const moreBtn = page.locator('button[aria-label="المزيد من الخيارات"]').first();
    await expect(moreBtn).toBeVisible();
    await moreBtn.click();
    await page.locator('button:has-text("تسجيل الخروج")').click();
  } else {
    await page.locator('button[aria-label="تسجيل الخروج من البوابة الأكاديمية"]').click();
  }
  await expect(page).toHaveURL(/\/login\?reason=logged_out/, { timeout: 15000 });
}

test.describe('Phase 5 — Instructor Portal (/doctor) E2E & WCAG 2.1 AA Suite', () => {
  test('Full Instructor workflow: auth isolation, exam draft->publish + student verification, code gen + CSV BOM, announcement, logout, and axe-core', async ({
    page,
    isMobile,
  }) => {
    const runTag = `${isMobile ? 'mobile' : 'desktop'}-${Date.now()}`;
    const examTitle = `كويز E2E التعلم العميق ${runTag}`;
    const annTitle = `إعلان محاضرة E2E ${runTag}`;

    // 1. Login as instructor -> lands on /doctor
    await page.goto('/login');
    await page.locator('#loginIdentifier').fill(INSTRUCTOR_NATIONAL_ID);
    await page.locator('#loginPassword').fill(INSTRUCTOR_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/doctor$/, { timeout: 15000 });
    await expect(page.locator('header').getByText('بوابة أعضاء هيئة التدريس')).toBeVisible();

    // Check 360px zero horizontal overflow on Mobile Chrome
    if (isMobile) {
      await page.setViewportSize({ width: 360, height: 800 });
      const overflowDoctor = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowDoctor).toBe(false);
    }

    // 5a. Accessibility check on /doctor
    await page.waitForLoadState('networkidle');
    const axeDoctor = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      axeDoctor.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    ).toEqual([]);

    // 5b. Accessibility check on /doctor/courses & /doctor/courses/ai-302
    await page.goto('/doctor/courses');
    await expect(page).toHaveURL(/\/doctor\/courses$/);
    await page.waitForLoadState('networkidle');
    if (isMobile) {
      const overflowCourses = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowCourses).toBe(false);
    }
    const axeCourses = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      axeCourses.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    ).toEqual([]);

    // 2. Create draft exam -> add MCQ question -> publish
    await page.goto('/doctor/exams');
    await expect(page).toHaveURL(/\/doctor\/exams$/);
    await page.waitForLoadState('networkidle');
    const axeExams = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      axeExams.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    ).toEqual([]);

    await page.goto('/doctor/exams/new');
    await expect(page).toHaveURL(/\/doctor\/exams\/new$/);

    await page.locator('#examTitle').fill(examTitle);
    await page.getByRole('button', { name: /كتابة الأسئلة واختيار الإجابات يدوياً/ }).click();
    await page.locator('textarea[placeholder="اكتب نص السؤال هنا..."]').first().fill('What is ReLU(5)?');
    await page.locator('input[placeholder="نص الخيار A"]').first().fill('5');
    await page.locator('input[placeholder="نص الخيار B"]').first().fill('0');
    await page.locator('input[placeholder="نص الخيار C"]').first().fill('-5');
    await page.locator('input[placeholder="نص الخيار D"]').first().fill('1');

    // Save as draft first
    await page.locator('button:has-text("حفظ كمسودة")').click();
    await expect(page).toHaveURL(/\/doctor\/exams$/, { timeout: 15000 });
    await expect(page.locator(`text=${examTitle}`).first()).toBeVisible();

    // Open edit page of the newly created draft and publish
    const examCard = page.locator('div.bg-white.rounded-2xl').filter({ hasText: examTitle }).first();
    await examCard.locator('a:has-text("تعديل الامتحان")').click();
    await expect(page).toHaveURL(/\/doctor\/exams\/exam-.*\/edit$/);

    await page.locator('button:has-text("نشر الامتحان للطلاب")').click();
    await expect(page.locator('text=تم حفظ ونشر الامتحان بنجاح')).toBeVisible({ timeout: 15000 });

    // 3. Generate course access code & verify CSV export returns UTF-8 BOM + private, no-store
    await page.goto('/doctor/students');
    await expect(page).toHaveURL(/\/doctor\/students$/);
    if (isMobile) {
      const overflowStudents = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowStudents).toBe(false);
    }

    await page.locator('#batchCountInput').fill('2');
    await page.locator('button:has-text("توليد الأكواد")').click();
    await expect(page.locator('text=الأكواد المولّدة حديثاً')).toBeVisible({ timeout: 15000 });

    const exportRes = await page.request.get('/api/doctor/codes/export?courseId=ai-302');
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()['content-type']).toContain('text/csv; charset=utf-8');
    expect(exportRes.headers()['cache-control']).toBe('private, no-store');
    const exportBody = await exportRes.body();
    expect(Array.from(exportBody.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);

    // 4. Send course announcement -> logout -> /login?reason=logged_out
    await page.goto('/doctor/settings');
    await expect(page).toHaveURL(/\/doctor\/settings$/);
    await page.locator('#announcementTitle').fill(annTitle);
    await page.locator('#announcementBody').fill('تم رفع محتوى جديد وتحديد موعد الاختبار.');
    await page.locator('button:has-text("إرسال الإعلان للطلاب")').click();
    await expect(page.locator('text=تم إرسال الإعلان بنجاح')).toBeVisible({ timeout: 15000 });

    if (isMobile) {
      await page.locator('button[aria-label="تسجيل الخروج"]').first().click();
    } else {
      await page.locator('button[aria-label="تسجيل الخروج من بوابة أعضاء هيئة التدريس"]').click();
    }
    await expect(page).toHaveURL(/\/login\?reason=logged_out/, { timeout: 15000 });

    // 5. Verify student isolation & notification/exam visibility
    await loginStudentDeterministically(page);

    // Student hitting /doctor is redirected to / and /api/doctor/dashboard returns 403
    await page.goto('/doctor');
    await expect(page).toHaveURL(/\/(#.*)?$/, { timeout: 15000 });
    const studentApiRes = await page.request.get('/api/doctor/dashboard');
    expect(studentApiRes.status()).toBe(403);

    // Verify student sees the newly published exam on /exams (filtering by its unique title)
    await page.goto('/exams');
    const searchInput = page.getByPlaceholder('ابحث باسم المادة، كود المقرر، عنوان الاختبار، أو اسم الدكتور...').first();
    await searchInput.fill(examTitle);
    await expect(page.locator('h3:has-text("أساسيات التعلم العميق")')).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator('text=1 سؤال').first()).toBeVisible();

    // Verify student received notifications for exam & announcement via /api/notifications
    const notifRes = await page.request.get('/api/notifications');
    expect(notifRes.status()).toBe(200);
    const notifJson = await notifRes.json();
    const titles = (notifJson.notifications || []).map((n: { title: string }) => n.title);
    expect(titles.some((t: string) => t.includes(examTitle))).toBe(true);
    expect(titles.some((t: string) => t.includes(annTitle))).toBe(true);

    await logoutStudent(page, isMobile);
  });
});
