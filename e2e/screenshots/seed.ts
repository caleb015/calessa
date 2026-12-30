import { query } from '../support/db';
import type { AdminApi } from '../support/api';

/** A believable wedding, all made up. */
export async function seedExampleWedding(admin: AdminApi) {
  await admin.settings({ rsvpDeadline: '2027-01-07T12:00:00.000Z' }); // 8:00 PM on 7 January, Manila
  await admin.event({ title: 'Ceremony & Reception', tagline: 'Where forever begins', venueName: 'The Emerald Events Place', address: 'Tagaytay City, Cavite', startTime: '2027-02-12T08:00:00.000Z', endTime: '2027-02-12T13:00:00.000Z', mapUrl: 'https://maps.google.com/?q=Tagaytay', showOnHomepage: true, displayOrder: 0 });
  await admin.event({ title: 'Afterparty Celebration', tagline: 'One more drink(s)', venueName: 'The Pavo Luxury Villa', address: 'Tagaytay City, Cavite', startTime: '2027-02-12T13:00:00.000Z', endTime: '2027-02-12T17:00:00.000Z', showOnHomepage: true, displayOrder: 1 });

  const marco = await admin.guest({ primaryName: 'Marco Reyes', email: 'marco@example.com', group: 'Family', partyName: 'The Reyes Family' });
  const ella = await admin.guest({ primaryName: 'Ella Reyes', group: 'Family', plusOneOfId: marco.id });
  await admin.guest({ primaryName: 'Theo Reyes', group: 'Family', plusOneOfId: marco.id });
  const ana = await admin.guest({ primaryName: 'Ana Cruz', email: 'ana@example.com', group: 'Friends', plusOneAllowed: true, requiresMealSelection: true });
  const mia = await admin.guest({ primaryName: 'Mia Santos', email: 'mia@example.com', group: 'Friends', requiresMealSelection: true });
  const paolo = await admin.guest({ primaryName: 'Paolo Tan', email: 'paolo@example.com', group: 'Work' });
  const lola = await admin.guest({ primaryName: 'Lola Nena', group: 'Family', phone: '0917 123 4567' });
  await admin.guest({ primaryName: 'Sam Uy', email: 'sam@example.com', group: 'Work' });
  await admin.guest({ primaryName: 'Rina Go', email: 'rina@example.com', group: 'Friends' });

  await admin.rsvp(marco.invitationCode, {
    status: 'ATTENDING', attendeeCount: 1, email: 'marco@example.com', message: 'Counting the days! So happy for you both.',
    household: [{ guestId: ella.id, status: 'ATTENDING', dietaryRestrictions: 'Nut allergy' }],
  });
  await admin.rsvp(ana.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'ana@example.com', plusOneName: 'Ben Lim', mealPreference: 'Fish', songRequest: 'September, Earth, Wind & Fire' });
  await admin.rsvp(mia.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'mia@example.com', mealPreference: 'Vegetarian', dietaryRestrictions: 'Vegetarian, no eggs', message: 'I wouldn\'t miss it for the world. See you in Tagaytay!' });
  await admin.rsvp(paolo.invitationCode, { status: 'DECLINED', attendeeCount: 0, message: 'So sorry we can\'t make it. Wishing you both a lifetime of happiness.' });
  await admin.rsvp(lola.invitationCode, { status: 'ATTENDING', attendeeCount: 1, email: 'lola@example.com', dietaryRestrictions: 'Low sodium, please', message: 'Mahal ko kayo. Can\'t wait to dance with you!', songRequest: 'Can\'t Help Falling in Love' });

  const family = await admin.table({ tableNumber: 1, name: 'Family', capacity: 8 });
  const friends = await admin.table({ tableNumber: 2, name: 'Friends', capacity: 8 });
  const work = await admin.table({ tableNumber: 3, name: 'Work', capacity: 6 });
  for (const g of [marco, ella, lola]) await admin.seat(g.id, family.id);
  for (const g of [ana, mia]) await admin.seat(g.id, friends.id);
  await admin.seat(paolo.id, work.id); // declined after being seated: shows the red flag

  for (const [i, [imageUrl, title]] of ([['/images/hero.png', 'Engagement shoot'], ['/images/fuji-b2b.jpg', 'Mt. Fuji'], ['/images/rsvp-bg.jpg', 'Flowers'], ['/images/link-preview.jpg', 'Us']] as const).entries()) {
    await admin.call('POST', '/admin/gallery', { imageUrl, title, isPublished: true, showOnHomepage: true, displayOrder: i });
  }
  // A guest's photo waiting for approval.
  await query('insert into "GalleryImage" (id, "imageUrl", "guestId", "isPublished", "showOnHomepage", "displayOrder", "updatedAt") values (gen_random_uuid(), $1, $2, false, false, 10, now())', ['/images/fuji-b2b-cut.png', ana.id]);
  // Google Drive shown as connected (made-up account), with all but one photo copied.
  await query(`insert into "GoogleDriveConnection" (id, "refreshTokenSecret", "accountEmail", "folderId", "beforeFolderId", "afterFolderId", "updatedAt") values ('singleton', 'example', 'raissaandcaleb@example.com', 'example', 'example-b', 'example-a', now())`);
  await query(`update "GalleryImage" set "driveFileId" = 'example', "driveCopiedAt" = now() where "guestId" is null`);

  return { marco, ana };
}

