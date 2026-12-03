// pm2 process definition for the portfolio (ariffadlysiregar.my.id).
//
// One Go binary, built by `make build`; pm2 runs it directly with no
// interpreter, so a restart is a process restart, not a rebuild. All runtime
// config (port, database, Garage, admin path) lives in .env next to this file,
// which the server reads from its working directory.
//
//   make build && pm2 start ecosystem.config.js && pm2 save
//   make build && pm2 restart my-portfolio        # redeploy
module.exports = {
  apps: [
    {
      name: "my-portfolio",
      cwd: __dirname,
      script: "./bin/portfolio",
      interpreter: "none",
      // Go's runtime does not leak the way a Node process does; a ceiling this
      // high is a crash guard, not a routine restart.
      max_memory_restart: "300M",
      exp_backoff_restart_delay: 200,
      max_restarts: 10,
      min_uptime: "10s",
      autorestart: true,
      watch: false,
      kill_timeout: 10000,
      out_file: "./logs/my-portfolio-out.log",
      error_file: "./logs/my-portfolio-error.log",
      merge_logs: true,
      time: true,
    },
  ],
};
