import 'dotenv/config'; // PHẢI ở dòng đầu tiên — nạp .env trước khi bất kỳ module nào khác (FabricService, ...) được import và đọc process.env

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { WinstonModule, WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { winstonConfig } from './config/logger.config';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { trustedProxyRanges } from './auth/rate-limit';
import { runRequestContext } from './common/request-context';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: WinstonModule.createLogger(winstonConfig),
  });

  app.useBodyParser('json', { limit: '16mb' });
  app.use((req, res, next) => {
    const supplied = req.header('x-request-id');
    const requestId =
      supplied && /^[0-9a-f-]{36}$/i.test(supplied) ? supplied : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    runRequestContext(requestId, next);
  });
  app.set('trust proxy', trustedProxyRanges(process.env.TRUSTED_PROXY_CIDRS));
  app.use(helmet());
  app.setGlobalPrefix('api');
  const webOrigins = (process.env.WEB_URL || 'http://localhost:3000')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  app.enableCors({
    origin: Array.from(new Set([...webOrigins, 'http://localhost:3001'])),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter(), new HttpExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('Diploma Chain API')
    .setDescription('Hệ thống xác thực văn bằng blockchain - ĐH Thủy Lợi')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const host = process.env.HOST?.trim();
  if (host) {
    await app.listen(process.env.PORT || 3001, host);
  } else {
    await app.listen(process.env.PORT || 3001);
  }
}
bootstrap();
