import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleDriveService } from './google-drive.service';
import { GalleryUploadsService } from '../gallery-uploads/gallery-uploads.service';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as unknown as ConfigService;
const count = jest.fn().mockResolvedValue(0);
const prisma = {
  googleDriveConnection: { findUnique: jest.fn().mockResolvedValue(null) },
  galleryImage: { count, findFirst: jest.fn().mockResolvedValue(null) },
};

describe('GoogleDriveService without the Google Cloud settings', () => {
  const service = new GoogleDriveService(prisma as never, config({ JWT_SECRET: 's' }));

  it('refuses to start connecting, saying what is missing', () => {
    expect(() => service.connectUrl('admin-1')).toThrow(ServiceUnavailableException);
    expect(() => service.connectUrl('admin-1')).toThrow(/GOOGLE_DRIVE_CLIENT_ID/);
  });

  it('reports not set up, so the dashboard can say so', async () => {
    expect(await service.status()).toMatchObject({ configured: false, connected: false, folderUrl: null });
  });

  it('turns a sign-in that comes back anyway into an error, without connecting', async () => {
    expect(await service.finishConnecting({ code: 'c', state: 'x.y' })).toBe('http://localhost:3000/dashboard/content?tab=gallery&drive=error');
  });
});

describe('Guests sharing photos', () => {
  const URL_A = 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_2400/v1/calessa/guests/a.jpg';
  const make = (alreadyShared: string[]) => {
    const db = {
      weddingSettings: { findUnique: jest.fn().mockResolvedValue({ isPublic: true }) },
      gallerySettings: { findUnique: jest.fn().mockResolvedValue({ uploadsEnabled: true, requireApproval: true }) },
      guest: { findUnique: jest.fn().mockResolvedValue({ id: 'ana', primaryName: 'Ana' }) },
      galleryImage: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue(alreadyShared.map(imageUrl => ({ imageUrl }))),
        aggregate: jest.fn().mockResolvedValue({ _max: { displayOrder: 0 } }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const uploads = { isGenuineUpload: jest.fn().mockReturnValue(true), deliveryUrl: jest.fn().mockReturnValue(URL_A) };
    const driveCopy = { scheduleCopy: jest.fn() };
    return { service: new GalleryUploadsService(db as never, uploads as never, driveCopy as never), driveCopy, db };
  };
  const image = { publicId: 'calessa/guests/a', version: 1, format: 'jpg' };

  it('asks for the new photos to be copied to Google Drive straight away (even before approval)', async () => {
    const { service, driveCopy, db } = make([]);
    expect(await service.addUploads('ANA', [image] as never)).toEqual({ added: 1, pendingApproval: true });
    expect(db.galleryImage.createMany).toHaveBeenCalled();
    expect(driveCopy.scheduleCopy).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing when every photo was already shared', async () => {
    const { service, driveCopy } = make([URL_A]);
    expect(await service.addUploads('ANA', [image] as never)).toEqual({ added: 0, pendingApproval: true });
    expect(driveCopy.scheduleCopy).not.toHaveBeenCalled();
  });
});
