use std::error::Error;

mod config;
mod control_plane;
mod yellowstone;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    dotenv::dotenv().ok();
    dotenv::from_filename(".env.local").ok();

    let config = config::AppConfig::from_env();

    println!("Starting Stealthpay Rust Yellowstone indexer...");
    println!(
        "   LaserStream URL: {}",
        config.laserstream_url.as_deref().unwrap_or("not configured")
    );
    println!(
        "   LaserStream token: {}",
        if config.laserstream_token.is_some() {
            "set"
        } else {
            "not set"
        }
    );
    println!("   Control plane: {}", config.control_plane_api_url);
    println!(
        "   Control plane token: {}",
        if config.control_plane_service_token.is_some() {
            "set"
        } else {
            "not set"
        }
    );
    println!("   Umbra program: {}", config.umbra_program_id);
    println!("   USDC mint: {}", config.usdc_mint);

    let control_plane = control_plane::ControlPlaneClient::new(
        config.control_plane_api_url.clone(),
        config.control_plane_service_token.clone(),
    );
    let worker = yellowstone::YellowstoneWorker::new(config, control_plane);
    worker.run().await;

    Ok(())
}
