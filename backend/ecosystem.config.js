module.exports = {
  apps: [{
    name: 'verova-backend',
    script: 'server.js',
    // NOT 'max'. PM2 resolves 'max' via os.cpus().length, which reads the HOST's
    // core count rather than the container's allocation — so the fork count is
    // whatever machine we happen to land on, unrelated to the 8 vCPU / 8 GB we
    // actually get. Each fork carries its own pg pool and its own in-memory
    // caches, so cost multiplies while cache hit rate divides, and N forks at
    // max_memory_restart 512M can add up past the memory ceiling.
    //
    // This workload is I/O-bound (waiting on Claude and Postgres), not CPU-bound,
    // so one process already keeps the box busy; two just means one can die
    // without taking the service down. Raise WEB_CONCURRENCY if profiling ever
    // shows the event loop itself is the bottleneck.
    instances: Number(process.env.WEB_CONCURRENCY) || 2,
    exec_mode: 'cluster',
    max_memory_restart: '512M',
    env: {
      NODE_ENV: 'production',
    },
  }],
};
