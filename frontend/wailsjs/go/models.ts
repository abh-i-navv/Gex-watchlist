export namespace storage {
	
	export class CustomTarget {
	    symbol: string;
	    expiry: string;
	
	    static createFrom(source: any = {}) {
	        return new CustomTarget(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.symbol = source["symbol"];
	        this.expiry = source["expiry"];
	    }
	}
	export class Preferences {
	    method: string;
	    auto_refresh: boolean;
	    refresh_interval_sec: number;
	    custom_symbol: string;
	    custom_expiry: string;
	    custom_date: string;
	    custom_cards: CustomTarget[];
	
	    static createFrom(source: any = {}) {
	        return new Preferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.method = source["method"];
	        this.auto_refresh = source["auto_refresh"];
	        this.refresh_interval_sec = source["refresh_interval_sec"];
	        this.custom_symbol = source["custom_symbol"];
	        this.custom_expiry = source["custom_expiry"];
	        this.custom_date = source["custom_date"];
	        this.custom_cards = this.convertValues(source["custom_cards"], CustomTarget);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace tanuki {
	
	export class ConfluenceItem {
	    strike: number;
	    count: number;
	    levels: string[];
	
	    static createFrom(source: any = {}) {
	        return new ConfluenceItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.strike = source["strike"];
	        this.count = source["count"];
	        this.levels = source["levels"];
	    }
	}
	export class ProfileInfo {
	    state: string;
	    polarity: string;
	    state_description: string;
	    is_broken: boolean;
	    oi_share_pct: number;
	    confluence: ConfluenceItem[];
	
	    static createFrom(source: any = {}) {
	        return new ProfileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.polarity = source["polarity"];
	        this.state_description = source["state_description"];
	        this.is_broken = source["is_broken"];
	        this.oi_share_pct = source["oi_share_pct"];
	        this.confluence = this.convertValues(source["confluence"], ConfluenceItem);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LevelValue {
	    strike: number;
	    weight?: number;
	
	    static createFrom(source: any = {}) {
	        return new LevelValue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.strike = source["strike"];
	        this.weight = source["weight"];
	    }
	}
	export class GammaSummary {
	    symbol: string;
	    requested_expiry: string;
	    expiration_date: string;
	    dte: number;
	    aliases: string[];
	    is_monthly: boolean;
	    snapshot_at: string;
	    spot_price: number;
	    method: string;
	    primary_levels: Record<string, LevelValue>;
	    secondary_levels: Record<string, LevelValue>;
	    profile?: ProfileInfo;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new GammaSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.symbol = source["symbol"];
	        this.requested_expiry = source["requested_expiry"];
	        this.expiration_date = source["expiration_date"];
	        this.dte = source["dte"];
	        this.aliases = source["aliases"];
	        this.is_monthly = source["is_monthly"];
	        this.snapshot_at = source["snapshot_at"];
	        this.spot_price = source["spot_price"];
	        this.method = source["method"];
	        this.primary_levels = this.convertValues(source["primary_levels"], LevelValue, true);
	        this.secondary_levels = this.convertValues(source["secondary_levels"], LevelValue, true);
	        this.profile = this.convertValues(source["profile"], ProfileInfo);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	

}

