import { DataSource } from 'typeorm';
import { ForecastJobStatus } from '../types/forecast-job-status';
import ForecastJob from '../entities/forecast-job';
import DatabaseNotificationService from '../services/db-notification.service';
import type ForecastService from '../services/forecast.service';
import ForecastData from '../entities/forecast-data';
import type { IForecastData } from '../services/forecast.service';

class ForecastWorker {
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly notificationService: DatabaseNotificationService,
    private readonly forecastService: ForecastService
  ) {}

  async start() {
    await this.notificationService.listen('forecast_jobs', async payload => {
      console.log('Received notification:', payload);

      this.running = true;
      try {
        await this.processPendingJobs();
      } catch (error) {
        console.error('Error processing pending jobs:', error);
      } finally {
        this.running = false;
      }
    });
  }

  async processPendingJobs() {
    while (this.running) {
      const processingJob = await this.dataSource.transaction(async manager => {
        const forecastJobsRepository = manager.getRepository(ForecastJob);

        const pendingJob = await forecastJobsRepository
          .createQueryBuilder('job')
          .where('job.status = :status', { status: ForecastJobStatus.PENDING })
          .orderBy('job.createdAt', 'ASC')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .getOne();

        if (!pendingJob) return null;

        await forecastJobsRepository.update(
          { id: pendingJob.id },
          { status: ForecastJobStatus.IN_PROGRESS }
        );

        return pendingJob;
      });

      if (!processingJob) break;

      console.log('Processing job:', processingJob.id);
      await this.runForecast(processingJob);
    }
  }

  async runForecast(job: ForecastJob) {
    const forecastData = await this.dataSource.query(
      `
      WITH vendas AS (
        SELECT o.order_purchase_timestamp::date AS ds,
               count(*)                         AS y
        FROM order_items i
        JOIN orders     o ON o.order_id   = i.order_id
        JOIN products   p ON p.product_id = i.product_id
        JOIN categories c ON c.product_category_name = p.product_category_name
        WHERE c.id = $1
          AND o.order_status NOT IN ('canceled', 'unavailable', 'created')
          AND o.order_purchase_timestamp >= '2017-01-01'
          AND o.order_purchase_timestamp <  '2018-08-23'
        GROUP BY 1
      )
      SELECT d::date AS ds,
             COALESCE(v.y, 0) AS y
      FROM generate_series('2017-01-01'::timestamp, '2018-08-22'::timestamp, interval '1 day') AS d
      LEFT JOIN vendas v ON v.ds = d::date
      ORDER BY ds;
    `,
      [job.categoryId]
    );

    const response = await this.forecastService.forecast(forecastData);

    await this.dataSource.getRepository(ForecastJob).update(
      { id: job.id },
      {
        status: ForecastJobStatus.COMPLETED,
        finishedAt: new Date(),
        metrics: response.data.metrics
      }
    );

    const savedForecasts: ForecastData[] = [];
    response.data.forecast.map(forecast => {
      const createdForecast = this.dataSource
        .getRepository(ForecastData)
        .create({
          forecastDate: new Date(forecast.ds),
          predicted: forecast.yhat,
          predictedLower: forecast.yhat_lower,
          predictedUpper: forecast.yhat_upper,
          category: { id: job.categoryId },
          run: job
        });

      savedForecasts.push(createdForecast);
    });

    await this.dataSource.getRepository(ForecastData).save(savedForecasts);
  }
}

export default ForecastWorker;
