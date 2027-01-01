import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('reports a healthy database', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.details.database.status).toBe('up');
  });

  it('returns 404 for unknown routes', () =>
    request(app.getHttpServer()).get('/api/khong-ton-tai').expect(404));

  it.each(['/api/cert/pending', '/api/students', '/api/cert/candidates'])(
    'requires a session for GET %s',
    (path) => request(app.getHttpServer()).get(path).expect(401),
  );

  it.each(['/api/verify', '/api/cert/request', '/api/cert/revoke'])(
    'requires a session for POST %s',
    (path) => request(app.getHttpServer()).post(path).send({}).expect(401),
  );

  it('rejects a forged token', () =>
    request(app.getHttpServer())
      .get('/api/cert/pending')
      .set('Authorization', 'Bearer khong.hop.le')
      .expect(401));
});
