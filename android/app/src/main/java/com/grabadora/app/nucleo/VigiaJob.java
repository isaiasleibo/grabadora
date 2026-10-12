package com.grabadora.app.nucleo;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/**
 * El segundo vigía, cada 15 minutos (lo mínimo que permite Android). No depende
 * de las alarmas, y JobScheduler lo vuelve a programar solo al encender.
 */
public class VigiaJob extends JobService {

    private static final int ID = 7001;

    @Override
    public boolean onStartJob(JobParameters params) {
        Reanimar.intentar(this, "vigía (job)");
        return false;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    static void programar(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js.getPendingJob(ID) != null) return;
        JobInfo j = new JobInfo.Builder(ID, new ComponentName(c, VigiaJob.class))
            .setPeriodic(15 * 60_000L)
            .setPersisted(true)
            .build();
        try {
            js.schedule(j);
        } catch (Exception ignorada) {
            // el otro vigía alcanza
        }
    }

    static void cancelar(Context c) {
        c.getSystemService(JobScheduler.class).cancel(ID);
    }
}
